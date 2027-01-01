// Insights tab: cash flow, budget shape, and where the money goes in detail.
// All numbers come from js/analyze.js; this file only draws them.

import { ESSENTIALS } from './config.js';
import { cashflow, categoryGrid, topMerchants, recurring, byAccount, sizeBuckets, largest, peakDrivers } from './analyze.js';
import { renderCashflow, renderMix, money, monthLabel, css } from './charts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (n, digits = 0) => `${(n * 100).toFixed(digits)}%`;
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
const shortDate = (iso) => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** One horizontal-bar row, same look as the category list on the Overview tab. */
const barRow = ({ attrs, name, sub, value, max, amount, note, title }) => `<button class="catrow wide" ${attrs} title="${esc(title || '')}">
  <span class="name"><span>${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></span>
  <span class="track"><span class="fill" style="width:${Math.max(0, (value / (max || 1)) * 100).toFixed(2)}%;display:block"></span></span>
  <span class="amt">${esc(amount)}</span><span class="pct">${esc(note)}</span></button>`;

/**
 * ctx: { scoped, spend, months, on: { month(m) } }. Clicks on rows and cells are handled in app.js via data attributes.
 */
export function renderInsights({ scoped, spend, months, on }) {
  const flow = cashflow(scoped, months);
  const grid = categoryGrid(spend, months);
  const merchants = topMerchants(spend, 15);
  const repeats = recurring(spend, grid.active);
  const buckets = sizeBuckets(spend);
  const T = flow.total;

  // ---- KPI tiles -----------------------------------------------------------
  const hasIncome = T.income > 0;
  const tiles = [
    ['Income', hasIncome ? money(T.income, 0) : '—', hasIncome ? `${money(T.income / grid.active, 0)} a month` : 'No income rows in this period'],
    ['Spending', money(T.spend, 0), hasIncome ? `${pct(T.spend / T.income)} of income` : `${money(T.spend / grid.active, 0)} a month`],
    [T.net >= 0 ? 'Kept after spending' : 'Overspent', hasIncome ? money(Math.abs(T.net), 0) : '—', hasIncome ? `savings rate ${pct(T.rate)}` : 'Needs income to calculate'],
    ['Invested', money(T.invested, 0), hasIncome && T.invested > 0 ? `${pct(T.invested / T.income)} of income` : 'net contributions'],
  ];
  $('insKpis').innerHTML = tiles.map(([label, value, sub]) => `<div class="kpi"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="sub">${esc(sub)}</div></div>`).join('');

  // ---- Highlights ----------------------------------------------------------
  const notes = [];
  if (hasIncome) {
    notes.push(T.net >= 0
      ? `You kept <b>${pct(T.rate)}</b> of your income: ${money(T.net, 0)} left from ${money(T.income, 0)} after spending.`
      : `Spending ran <b>${money(-T.net, 0)}</b> over the income recorded here (${money(T.income, 0)}).`);
  } else notes.push('No income is recorded for this period. Import a checking statement to see savings and cash flow.');
  const peak = peakDrivers(grid, months);
  if (peak && peak.total > peak.average * 1.05) {
    const why = peak.drivers.map((d) => `${esc(d.category)} (+${money(d.over, 0)})`).join(' and ');
    notes.push(`<b>${esc(monthLabel(peak.month, true))}</b> was the costliest month at ${money(peak.total, 0)}, ${money(peak.total - peak.average, 0)} above average${why ? `, driven by ${why}` : ''}.`);
  }
  if (T.spend > 0) notes.push(`Essentials took <b>${pct(T.essential / T.spend)}</b> of spending (${money(T.essential / grid.active, 0)} a month); the rest, ${money(T.discretionary / grid.active, 0)} a month, is discretionary.`);
  if (repeats.length) {
    const perMonth = repeats.reduce((s, r) => s + r.perMonth, 0);
    notes.push(`<b>${plural(repeats.length, 'recurring charge')}</b> add up to about ${money(perMonth, 0)} a month, or ${money(perMonth * 12, 0)} a year.`);
  }
  if (merchants.length && T.spend > 0) notes.push(`<b>${esc(merchants[0].merchant)}</b> is your biggest merchant: ${money(merchants[0].total, 0)} across ${plural(merchants[0].count, 'purchase')} (${pct(merchants[0].total / T.spend, 1)} of spending).`);
  if (buckets[0].count) notes.push(`<b>${plural(buckets[0].count, 'purchase')}</b> under $25 added up to ${money(buckets[0].total, 0)}.`);
  $('insHighlights').innerHTML = notes.map((n) => `<li>${n}</li>`).join('');

  // ---- Income vs spending --------------------------------------------------
  const cIncome = css('--s6'), cSpend = css('--accent');
  $('cashLegend').innerHTML = [['Income', cIncome], ['Spending', cSpend]].map(([n, c]) => `<span><span class="sw" style="background:${c}"></span>${n}</span>`).join('');
  renderCashflow($('cashChart'), {
    months, income: months.map((m) => flow.by[m].income), spend: months.map((m) => Math.max(0, flow.by[m].spend)),
    colors: [cIncome, cSpend], onPick: on.month,
  });
  renderAllocation(T, $('allocation'), 'Where each dollar of income went');

  // ---- Essentials vs discretionary ----------------------------------------
  const split = [
    { name: 'Essentials', key: 'essential', color: css('--s1'), values: months.map((m) => flow.by[m].essential) },
    { name: 'Discretionary', key: 'discretionary', color: css('--s2'), values: months.map((m) => flow.by[m].discretionary) },
  ];
  $('splitLegend').innerHTML = split.map((s) => `<span><span class="sw" style="background:${s.color}"></span>${s.name}</span>`).join('');
  $('splitSub').textContent = `Essentials: ${ESSENTIALS.join(', ')}`;
  renderMix($('splitChart'), { months, series: split, onPick: (m) => on.month(m) });

  // ---- By account ----------------------------------------------------------
  const accounts = byAccount(spend).filter((a) => a.total > 0);
  const aMax = Math.max(1, ...accounts.map((a) => a.total));
  $('acctList').innerHTML = accounts.map((a) => barRow({
    attrs: `data-account="${esc(a.account)}"`, name: a.account, value: a.total, max: aMax, amount: money(a.total, 0),
    note: T.spend > 0 ? pct(a.total / T.spend) : '', title: `${a.account}: ${money(a.total)} across ${plural(a.count, 'transaction')}`,
  })).join('') || '<p class="muted small">No spending in this period.</p>';

  renderGrid(grid, months);

  // ---- Top merchants -------------------------------------------------------
  const mMax = Math.max(1, ...merchants.map((m) => m.total));
  $('merchList').innerHTML = merchants.map((m) => barRow({
    attrs: `data-search="${esc(m.merchant)}"`, name: m.merchant, sub: m.category, value: m.total, max: mMax, amount: money(m.total, 0),
    note: `${m.count}×`, title: `${m.merchant}: ${money(m.total)} across ${plural(m.count, 'purchase')}, average ${money(m.total / Math.max(1, m.count))}`,
  })).join('') || '<p class="muted small">No spending in this period.</p>';

  // ---- Recurring -----------------------------------------------------------
  const shown = repeats.slice(0, 20);
  $('recurSub').textContent = repeats.length
    ? `${plural(repeats.length, 'merchant')} billed a steady amount in three or more months · about ${money(repeats.reduce((s, r) => s + r.perMonth, 0), 0)} a month`
    : 'Merchants billed a steady amount in three or more months';
  $('recurBody').innerHTML = shown.map((r) => `<tr data-search="${esc(r.merchant)}" title="Last charged ${esc(shortDate(r.lastDate))}">
    <td><div class="m">${esc(r.merchant)}</div><div class="d">${esc(r.category)}</div></td>
    <td class="num muted">${r.months} mo</td><td class="num">${esc(money(r.typical))}</td><td class="num">${esc(money(r.total, 0))}</td></tr>`).join('')
    + (repeats.length > shown.length ? `<tr class="emptyrow"><td colspan="4">and ${repeats.length - shown.length} smaller ones</td></tr>` : '')
    || '<tr class="emptyrow"><td colspan="4">No recurring charges found yet. They show up once a merchant appears in three months.</td></tr>';

  // ---- Largest purchases ---------------------------------------------------
  $('bigBody').innerHTML = largest(spend, 10, new Set(repeats.map((r) => r.merchant))).map((t) => `<tr data-search="${esc(t.merchant)}">
    <td class="date">${esc(shortDate(t.date))}</td><td><div class="m">${esc(t.merchant)}</div><div class="d">${esc(t.category)} · ${esc(t.account)}</div></td>
    <td class="num">${esc(money(t.amount))}</td></tr>`).join('') || '<tr class="emptyrow"><td colspan="3">No purchases in this period.</td></tr>';

  // ---- Purchase sizes ------------------------------------------------------
  const bMax = Math.max(1, ...buckets.map((b) => b.total));
  const bTotal = buckets.reduce((s, b) => s + b.total, 0);
  $('sizeList').innerHTML = buckets.map((b) => `<div class="catrow wide static" title="${esc(b.label)}: ${esc(money(b.total))} from ${plural(b.count, 'purchase')}">
    <span class="name"><span>${esc(b.label)}<small>${plural(b.count, 'purchase')}</small></span></span>
    <span class="track"><span class="fill" style="width:${((b.total / bMax) * 100).toFixed(2)}%;display:block"></span></span>
    <span class="amt">${esc(money(b.total, 0))}</span><span class="pct">${bTotal ? pct(b.total / bTotal) : ''}</span></div>`).join('');

  renderCoverage(scoped, months);
}

/** Rows loaded per account per month, so a missing statement is easy to spot when importing month by month. */
function renderCoverage(scoped, months) {
  const by = {};
  for (const t of scoped) ((by[t.account] ??= {})[t.month] = (by[t.account][t.month] || 0) + 1);
  const longSpan = new Set(months.map((m) => m.slice(0, 4))).size > 1;
  const accounts = Object.keys(by).sort();
  let gaps = 0;
  const body = accounts.map((a) => {
    const have = months.filter((m) => by[a][m]);
    const first = have[0], last = have[have.length - 1];
    return `<tr><th scope="row">${esc(a)}</th>${months.map((m) => {
      const n = by[a][m] || 0;
      if (n) return `<td class="num cell" data-m="${m}" data-acct="${esc(a)}" title="${esc(a)} · ${esc(monthLabel(m, true))}: ${plural(n, 'row')}">${n}</td>`;
      const gap = m > first && m < last;
      if (gap) gaps++;
      return `<td class="num ${gap ? 'gap' : 'zero'}" title="${esc(a)} · ${esc(monthLabel(m, true))}: ${gap ? 'no rows, although the months around it are loaded' : 'nothing loaded'}">${gap ? 'missing' : '·'}</td>`;
    }).join('')}<td class="num strong">${Object.values(by[a]).reduce((x, y) => x + y, 0).toLocaleString()}</td></tr>`;
  }).join('');
  $('coverSub').textContent = `Rows loaded for each account and month${gaps ? ` · ${plural(gaps, 'gap')} flagged: a month with nothing between months that have data` : ' · no gaps found'}`;
  $('coverTable').innerHTML = `<thead><tr><th>Account</th>${months.map((m) => `<th class="num">${esc(monthLabel(m))}${longSpan ? ` ’${m.slice(2, 4)}` : ''}</th>`).join('')}<th class="num">Rows</th></tr></thead><tbody>${body}</tbody>`;
}

/** "Where each dollar of income went": one part-to-whole bar with a labelled legend. */
export function renderAllocation(T, el, title) {
  if (!(T.income > 0)) { el.innerHTML = ''; return; }
  const parts = [
    ['Essentials', Math.max(0, T.essential), 'var(--s1)'], ['Discretionary', Math.max(0, T.discretionary), 'var(--s2)'],
    ['Invested', Math.max(0, T.invested), 'var(--s7)'], ['Left over', Math.max(0, T.left), 'var(--s-rest)'],
  ].filter((p) => p[1] > 0);
  const whole = Math.max(T.income, parts.reduce((s, p) => s + p[1], 0));
  const over = T.left < 0 ? `<p class="muted small">Spending and investing came to ${money(-T.left, 0)} more than the income recorded here, so the bar is scaled to the total going out.</p>` : '';
  el.innerHTML = `<h3>${esc(title)}</h3>
    <div class="alloc" role="img" aria-label="${esc(parts.map((p) => `${p[0]} ${pct(p[1] / whole)}`).join(', '))}">${parts.map(([n, v, c]) => `<span style="flex:${(v / whole).toFixed(4)};background:${c}" title="${esc(n)}: ${esc(money(v, 0))} (${pct(v / whole)})"></span>`).join('')}</div>
    <div class="legend alloc-legend">${parts.map(([n, v, c]) => `<span><span class="sw" style="background:${c}"></span>${esc(n)} <b>${esc(money(v, 0))}</b> ${pct(v / whole)}</span>`).join('')}</div>${over}`;
}

/** Category x month grid. Shading compares each category with its own months, so seasonality shows in every row. */
function renderGrid(grid, months) {
  const longSpan = new Set(months.map((m) => m.slice(0, 4))).size > 1;
  const head = months.map((m) => `<th class="num">${esc(monthLabel(m))}${longSpan ? ` ’${m.slice(2, 4)}` : ''}</th>`).join('');
  const body = grid.rows.map((r) => `<tr><th scope="row">${esc(r.category)}</th>${r.values.map((v, i) => {
    if (!(v > 0)) return `<td class="num zero"${v < 0 ? ` title="${esc(r.category)} · ${esc(monthLabel(months[i], true))}: ${esc(money(v))} (net refund)"` : ''}>${v < 0 ? esc(money(v, 0)) : '·'}</td>`;
    const shade = Math.round(8 + 52 * (v / r.max));
    const diff = r.average > 0 ? v / r.average - 1 : 0;
    const tip = `${r.category} · ${monthLabel(months[i], true)}: ${money(v)} (${Math.abs(diff) < 0.005 ? 'at' : pct(Math.abs(diff)) + (diff > 0 ? ' above' : ' below')} its monthly average)`;
    return `<td class="num cell" data-m="${months[i]}" data-c="${esc(r.category)}" style="background:color-mix(in srgb, var(--accent) ${shade}%, transparent)" title="${esc(tip)}">${esc(money(v, 0))}</td>`;
  }).join('')}<td class="num strong">${esc(money(r.total, 0))}</td><td class="num muted">${esc(money(r.average, 0))}</td><td class="num muted">${grid.total > 0 ? pct(r.total / grid.total, 1) : ''}</td></tr>`).join('');
  const foot = `<tr class="total"><th scope="row">Total</th>${grid.monthTotals.map((v, i) => `<td class="num cell" data-m="${months[i]}" title="${esc(monthLabel(months[i], true))}: ${esc(money(v))}">${esc(money(v, 0))}</td>`).join('')}<td class="num strong">${esc(money(grid.total, 0))}</td><td class="num">${esc(money(grid.total / grid.active, 0))}</td><td></td></tr>`;
  $('gridTable').innerHTML = `<thead><tr><th>Category</th>${head}<th class="num">Total</th><th class="num">Avg / mo</th><th class="num">Share</th></tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot>`;
}
