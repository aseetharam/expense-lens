// Chart.js rendering. Colors come from the CSS role tokens so light and dark
// mode each get their own validated steps.

import { CURRENCY, LOCALE } from './config.js';

export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const money = (n, digits = 2) => new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
const compact = (n) => new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY, notation: 'compact', maximumFractionDigits: 1 }).format(n);
export const monthLabel = (ym, long = false) => new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1)
  .toLocaleDateString(LOCALE, long ? { month: 'long', year: 'numeric' } : { month: 'short' });

const charts = {};
function mount(canvas, config) {
  charts[canvas.id]?.destroy();
  charts[canvas.id] = new globalThis.Chart(canvas, config);
}

function base() {
  const ink2 = css('--ink-2'), hair = css('--hair');
  return {
    responsive: true, maintainAspectRatio: false, animation: { duration: 250 },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: css('--ink'), titleColor: css('--surface'), bodyColor: css('--surface'), footerColor: css('--surface'),
        padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true,
      },
    },
    scales: {
      x: { grid: { display: false }, border: { color: css('--axis') }, ticks: { color: ink2, maxRotation: 0, autoSkipPadding: 8 } },
      y: { beginAtZero: true, grid: { color: hair }, border: { display: false }, ticks: { color: ink2, maxTicksLimit: 6, callback: (v) => compact(v) } },
    },
    onHover: (e, els) => { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
  };
}

// Dashed reference line for the monthly average, labelled with its name and number.
const avgLine = {
  id: 'avgLine',
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts.value) return;
    const { ctx, chartArea: a, scales: { y } } = chart;
    const py = y.getPixelForValue(opts.value);
    if (py < a.top || py > a.bottom) return;
    ctx.save();
    ctx.strokeStyle = opts.color; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    const text = `Avg ${money(opts.value, 0)}`;
    const w = ctx.measureText(text).width;
    ctx.fillStyle = opts.surface; ctx.globalAlpha = .85; ctx.fillRect(a.right - w - 8, py - 18, w + 8, 16); ctx.globalAlpha = 1;
    ctx.fillStyle = opts.color; ctx.fillText(text, a.right - 4, py - 3);
    ctx.restore();
  },
};

/** Monthly totals. One series, so one hue; the selected month keeps full strength. */
export function renderTrend(canvas, { months, values, selected, average, onPick }) {
  const accent = css('--accent'), dim = css('--accent-dim');
  const opts = base();
  opts.plugins.avgLine = { value: average, color: css('--ink-2'), surface: css('--surface') };
  opts.plugins.tooltip.callbacks = {
    title: (items) => monthLabel(months[items[0].dataIndex], true),
    label: (item) => ` ${money(item.parsed.y)}`,
    footer: (items) => (average ? `${items[0].parsed.y >= average ? '+' : '−'}${money(Math.abs(items[0].parsed.y - average), 0)} vs average` : ''),
  };
  // Deferred: the handler re-renders (destroys) this chart, which must not happen mid-event.
  opts.onClick = (_e, els) => { if (els.length) { const m = months[els[0].index]; setTimeout(() => onPick(m), 0); } };
  mount(canvas, {
    type: 'bar',
    data: {
      labels: months.map((m) => monthLabel(m)),
      datasets: [{
        data: values, maxBarThickness: 24, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom',
        backgroundColor: months.map((m) => (!selected || selected === m ? accent : dim)),
      }],
    },
    options: opts,
    plugins: [avgLine],
  });
}

/** Stacked category mix. series: [{ name, color, values[], parts? }] in fixed order. */
export function renderMix(canvas, { months, series, onPick }) {
  const surface = css('--surface');
  const opts = base();
  opts.scales.x.stacked = true; opts.scales.y.stacked = true;
  opts.interaction = { mode: 'nearest', intersect: true };
  opts.plugins.tooltip.callbacks = {
    title: (items) => monthLabel(months[items[0].dataIndex], true),
    label: (item) => {
      const total = series.reduce((s, x) => s + Math.max(0, x.values[item.dataIndex]), 0);
      return ` ${item.dataset.label}: ${money(item.parsed.y)} (${total ? Math.round((item.parsed.y / total) * 100) : 0}%)`;
    },
    afterLabel: (item) => {
      const parts = series[item.datasetIndex].parts?.[item.dataIndex];
      return parts ? parts.slice(0, 6).map(([n, v]) => `   ${n}: ${money(v, 0)}`) : [];
    },
    footer: (items) => `Month total ${money(series.reduce((s, x) => s + Math.max(0, x.values[items[0].dataIndex]), 0))}`,
  };
  opts.onClick = (_e, els) => { if (els.length) { const m = months[els[0].index], sr = series[els[0].datasetIndex]; setTimeout(() => onPick(m, sr), 0); } };
  mount(canvas, {
    type: 'bar',
    data: {
      labels: months.map((m) => monthLabel(m)),
      datasets: series.map((s) => ({
        label: s.name, data: s.values.map((v) => Math.max(0, v)), backgroundColor: s.color, maxBarThickness: 24,
        borderColor: surface, borderWidth: { top: 2, right: 0, bottom: 0, left: 0 }, borderRadius: 2, borderSkipped: false,
      })),
    },
    options: opts,
  });
}

/** Income next to spending for each month: two series on one dollar axis. */
export function renderCashflow(canvas, { months, income, spend, colors, onPick }) {
  const surface = css('--surface');
  const opts = base();
  opts.interaction = { mode: 'index', intersect: false };
  opts.plugins.tooltip.callbacks = {
    title: (items) => monthLabel(months[items[0].dataIndex], true),
    label: (item) => ` ${item.dataset.label}: ${money(item.parsed.y, 0)}`,
    footer: (items) => { const i = items[0].dataIndex, net = income[i] - spend[i]; return `${net >= 0 ? 'Kept' : 'Overspent'} ${money(Math.abs(net), 0)}`; },
  };
  opts.onClick = (e, _els, chart) => {
    const hit = chart.getElementsAtEventForMode(e, 'index', { intersect: false }, true);
    if (hit.length) { const m = months[hit[0].index]; setTimeout(() => onPick(m), 0); }
  };
  const bar = (label, data, color) => ({
    label, data, backgroundColor: color, maxBarThickness: 20, categoryPercentage: 0.7, barPercentage: 0.92,
    borderColor: surface, borderWidth: { top: 0, right: 1, bottom: 0, left: 1 }, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom',
  });
  mount(canvas, {
    type: 'bar',
    data: { labels: months.map((m) => monthLabel(m)), datasets: [bar('Income', income, colors[0]), bar('Spending', spend, colors[1])] },
    options: opts,
  });
}

const dayTitle = (month, day) => new Date(+month.slice(0, 4), +month.slice(5, 7) - 1, day)
  .toLocaleDateString(LOCALE, { weekday: 'short', month: 'short', day: 'numeric' });
const quiet = (opts) => { opts.onHover = undefined; return opts; };

/** Net spending on each day of one month. The tooltip names that day's biggest purchases. */
export function renderDaily(canvas, { month, values, items }) {
  const opts = quiet(base());
  opts.scales.x.ticks.autoSkipPadding = 10;
  opts.plugins.tooltip.callbacks = {
    title: (list) => dayTitle(month, list[0].dataIndex + 1),
    label: (item) => ` ${money(values[item.dataIndex])}`,
    afterBody: (list) => {
      const day = items[list[0].dataIndex];
      const lines = day.slice(0, 5).map((t) => `${t.merchant.slice(0, 26)}  ${money(t.amount, 0)}`);
      return day.length > 5 ? [...lines, `and ${day.length - 5} more`] : lines;
    },
  };
  mount(canvas, {
    type: 'bar',
    data: {
      labels: values.map((_, i) => i + 1),
      datasets: [{ data: values.map((v) => Math.max(0, v)), backgroundColor: css('--accent'), maxBarThickness: 18, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom' }],
    },
    options: opts,
  });
}

/** Running total through the month, next to the month before. series: [{ name, color, values[], dashed? }]. */
export function renderPace(canvas, { month, series }) {
  const opts = quiet(base());
  const days = Math.max(...series.map((s) => s.values.length));
  opts.interaction = { mode: 'index', intersect: false };
  opts.scales.x.ticks.autoSkipPadding = 10;
  opts.plugins.tooltip.callbacks = {
    title: (list) => `Through day ${list[0].dataIndex + 1}`,
    label: (item) => ` ${item.dataset.label}: ${money(item.parsed.y, 0)}`,
  };
  mount(canvas, {
    type: 'line',
    data: {
      labels: Array.from({ length: days }, (_, i) => i + 1),
      datasets: series.map((s) => ({
        label: s.name, data: s.values, borderColor: s.color, backgroundColor: s.color, borderWidth: 2, borderDash: s.dashed ? [5, 4] : [],
        pointRadius: 0, pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBorderColor: css('--surface'), tension: 0, spanGaps: false,
      })),
    },
    options: opts,
  });
}
