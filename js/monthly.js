// Monthly tab: one month at a time, compared with the month before and with
// the "usual" month (the average of up to six earlier months).

import { isCounted } from './config.js';
import { monthStats, recurringInMonth, topMerchants, byAccount, largest, shiftMonth } from './analyze.js';
import { renderAllocation } from './insights.js';
import { renderTrend, renderDaily, renderPace, money, monthLabel, css } from './charts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (n, digits = 0) => `${(n * 100).toFixed(digits)}%`;
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
const shortDate = (iso) => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const name = (ym) => monthLabel(ym, true).replace(/\s\d{4}$/, '');
/** "12% more than" / "8% less than" / "about the same as". */
const versus = (now, then) => { const d = then > 0 ? now / then - 1 : 0; return Math.abs(d) < 0.005 ? 'about the same as' : `${pct(Math.abs(d))} ${d > 0 ? 'more than' : 'less than'}`; };
const delta = (d) => (Math.abs(d) < 0.5 ? 'same' : `${d > 0 ? '▲' : '▼'} ${money(Math.abs(d), 0)}`);

/**
 * ctx: { all, month, dataMonths (sorted, oldest first), on: { pick(month) } }.
 * Row clicks are handled in app.js through data attributes.
 */
export function renderMonthly({ all, month, dataMonths, on }) {
  const s = monthStats(all, month);
  const F = s.flow, P = s.prevFlow;
  const latest = dataMonths[dataMonths.length - 1];
  const partial = month === latest && s.lastDay > 0 && s.lastDay < s.days - 2;

  // ---- month picker --------------------------------------------------------
  const i = dataMonths.indexOf(month);
  $('monSel').innerHTML = [...dataMonths].reverse().map((m) => `<option value="${m}"${m === month ? ' selected' : ''}>${esc(monthLabel(m, true))}</option>`).join('');
  $('monPrev').disabled = i <= 0;
  $('monNext').disabled = i < 0 || i >= dataMonths.length - 1;
  $('monNote').textContent = `${plural(s.txs.length, 'transaction')} from ${plural(new Set(s.txs.map((t) => t.account)).size, 'account')}${partial ? ` · loaded through ${shortDate(`${month}-${String(s.lastDay).padStart(2, '0')}`)}` : ''}`;

  // ---- KPI tiles -----------------------------------------------------------
  const hasIncome = F.income > 0;
  const tiles = [
    ['Spending', money(F.spend, 0), P ? `${versus(F.spend, P.spend)} ${name(s.prev)}` : (s.usual != null ? `usual month ${money(s.usual, 0)}` : `${plural(s.purchases, 'purchase')}`)],
    ['Income', hasIncome ? money(F.income, 0) : '—', hasIncome ? (P && P.income > 0 ? `${versus(F.income, P.income)} ${name(s.prev)}` : `${pct(F.spend / F.income)} of it spent`) : 'No income rows this month'],
    [F.net >= 0 ? 'Kept after spending' : 'Overspent', hasIncome ? money(Math.abs(F.net), 0) : '—', hasIncome ? `savings rate ${pct(F.rate)}` : 'Needs income to calculate'],
    ['Average per day', money(F.spend / (partial ? s.lastDay : s.days), 0), `${plural(s.purchases, 'purchase')} on ${plural(s.spendDays, 'day')}`],
  ];
  $('monKpis').innerHTML = tiles.map(([label, value, sub]) => `<div class="kpi"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="sub">${esc(sub)}</div></div>`).join('');

  // ---- Highlights ----------------------------------------------------------
  const notes = [];
  if (partial) notes.push(`Statements for this month are loaded through <b>${esc(shortDate(`${month}-${String(s.lastDay).padStart(2, '0')}`))}</b>, so the totals will grow as the rest arrives.`);
  if (s.usual != null && F.spend > 0) {
    const d = F.spend - s.usual;
    notes.push(Math.abs(d) < s.usual * 0.02
      ? `Spending of <b>${money(F.spend, 0)}</b> was right at your usual month (${money(s.usual, 0)}, the average of the previous ${plural(s.baseMonths, 'month')}).`
      : `Spending of ${money(F.spend, 0)} was <b>${money(Math.abs(d), 0)} ${d > 0 ? 'above' : 'below'}</b> your usual month (${money(s.usual, 0)}, the average of the previous ${plural(s.baseMonths, 'month')}).`);
    const movers = s.categories.map((c) => ({ ...c, d: c.amount - c.usual })).filter((c) => Math.abs(c.d) >= 25);
    const up = movers.filter((c) => c.d > 0).sort((a, b) => b.d - a.d).slice(0, 3);
    const down = movers.filter((c) => c.d < 0).sort((a, b) => a.d - b.d).slice(0, 2);
    if (up.length) notes.push(`Above usual: ${up.map((c) => `<b>${esc(c.category)}</b> (+${money(c.d, 0)})`).join(', ')}.`);
    if (down.length) notes.push(`Below usual: ${down.map((c) => `<b>${esc(c.category)}</b> (−${money(-c.d, 0)})`).join(', ')}.`);
  } else if (F.spend > 0) notes.push(`This is the first month loaded, so there is nothing to compare it with yet. Comparisons appear once an earlier month is imported.`);
  if (hasIncome) notes.push(F.net >= 0
    ? `You kept <b>${pct(F.rate)}</b> of this month's income: ${money(F.net, 0)} left from ${money(F.income, 0)}.`
    : `Spending ran <b>${money(-F.net, 0)}</b> over the income recorded this month (${money(F.income, 0)}).`);
  if (F.invested > 0) notes.push(`<b>${money(F.invested, 0)}</b> went to investments${hasIncome ? ` (${pct(F.invested / F.income)} of income)` : ''}.`);
  if (s.biggest) notes.push(`The largest purchase was <b>${esc(s.biggest.merchant)}</b> at ${money(s.biggest.amount, 0)} on ${esc(shortDate(s.biggest.date))}.`);
  if (!s.txs.length) notes.push('Nothing is loaded for this month.');
  $('monHighlights').innerHTML = notes.map((n) => `<li>${n}</li>`).join('');

  // ---- Categories against the usual month ---------------------------------
  const compare = s.usual != null;
  const cMax = Math.max(1, ...s.categories.map((c) => Math.max(c.amount, c.usual || 0)));
  $('monCatSub').textContent = compare
    ? `Bar: this month · tick: your usual month (average of the previous ${plural(s.baseMonths, 'month')}) · click to see the transactions`
    : 'Click a category to see its transactions';
  $('monCats').innerHTML = s.categories.map((c) => {
    const d = c.amount - (c.usual || 0);
    const tip = `${c.category}: ${money(c.amount)}${compare ? ` · usual ${money(c.usual)}` : ''}`;
    return `<button class="catrow wide vs" data-c="${esc(c.category)}" title="${esc(tip)}">
      <span class="name"><span>${esc(c.category)}</span></span>
      <span class="track"><span class="fill" style="width:${Math.max(0, (c.amount / cMax) * 100).toFixed(2)}%;display:block"></span>${compare && c.usual > 0 ? `<i class="mark" style="left:${((c.usual / cMax) * 100).toFixed(2)}%"></i>` : ''}</span>
      <span class="amt">${esc(money(c.amount, 0))}</span><span class="pct">${compare ? esc(delta(d)) : (F.spend > 0 ? pct(c.amount / F.spend) : '')}</span></button>`;
  }).join('') || '<p class="muted small">No spending this month.</p>';
  renderAllocation(F, $('monAllocation'), "Where this month's income went");

  // ---- Day by day ----------------------------------------------------------
  renderDaily($('monDaily'), { month, values: s.daily, items: s.dayItems });
  const line = [{ name: name(month), color: css('--accent'), values: partial ? s.cumulative.map((v, d) => (d < s.lastDay ? v : null)) : s.cumulative }];
  if (s.prevRun) line.push({ name: name(s.prev), color: css('--ink-2'), values: s.prevRun, dashed: true });
  $('monPaceLegend').innerHTML = line.map((l) => `<span><span class="sw line${l.dashed ? ' dashed' : ''}" style="color:${l.color}"></span>${esc(l.name)}</span>`).join('');
  renderPace($('monPace'), { month, series: line });

  // ---- The month in context ------------------------------------------------
  const end = shiftMonth(month, 11) <= latest ? shiftMonth(month, 11) : (latest > month ? latest : month);
  const span = Array.from({ length: 12 }, (_, k) => shiftMonth(end, k - 11));
  const totals = {};
  for (const t of all) if (isCounted(t)) totals[t.month] = (totals[t.month] || 0) + t.amount;
  const live = span.filter((m) => totals[m] > 0);
  renderTrend($('monTrend'), {
    months: span, values: span.map((m) => Math.max(0, totals[m] || 0)), selected: month,
    average: live.length > 1 ? live.reduce((a, m) => a + totals[m], 0) / live.length : 0,
    onPick: (m) => { if (dataMonths.includes(m)) on.pick(m); },
  });

  // ---- Merchants, accounts, recurring, largest ----------------------------
  const row = ({ attrs, label, sub, value, max, amount, note, title }) => `<button class="catrow wide" ${attrs} title="${esc(title || '')}">
    <span class="name"><span>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></span>
    <span class="track"><span class="fill" style="width:${Math.max(0, (value / (max || 1)) * 100).toFixed(2)}%;display:block"></span></span>
    <span class="amt">${esc(amount)}</span><span class="pct">${esc(note)}</span></button>`;
  const merchants = topMerchants(s.spend, 10);
  const mMax = Math.max(1, ...merchants.map((m) => m.total));
  $('monMerch').innerHTML = merchants.map((m) => row({
    attrs: `data-search="${esc(m.merchant)}"`, label: m.merchant, sub: m.category, value: m.total, max: mMax, amount: money(m.total, 0), note: `${m.count}×`,
    title: `${m.merchant}: ${money(m.total)} across ${plural(m.count, 'purchase')}`,
  })).join('') || '<p class="muted small">No spending this month.</p>';

  const accounts = byAccount(s.spend).filter((a) => a.total > 0);
  const aMax = Math.max(1, ...accounts.map((a) => a.total));
  $('monAccts').innerHTML = accounts.map((a) => row({
    attrs: `data-account="${esc(a.account)}"`, label: a.account, value: a.total, max: aMax, amount: money(a.total, 0), note: F.spend > 0 ? pct(a.total / F.spend) : '',
    title: `${a.account}: ${money(a.total)} across ${plural(a.count, 'transaction')}`,
  })).join('') || '<p class="muted small">No spending this month.</p>';

  const repeats = recurringInMonth(all.filter(isCounted), month);
  const billed = repeats.filter((r) => r.charged), missing = repeats.filter((r) => !r.charged);
  $('monRecurSub').textContent = repeats.length
    ? `${plural(billed.length, 'recurring charge')} billed, ${money(billed.reduce((a, r) => a + r.amount, 0), 0)} in all${missing.length ? ` · ${missing.length} expected but not seen` : ''}`
    : 'Merchants billed a steady amount in three or more months';
  const shown = repeats.slice(0, 12);
  $('monRecurBody').innerHTML = shown.map((r) => `<tr data-search="${esc(r.merchant)}">
    <td><div class="m">${esc(r.merchant)}</div><div class="d">${esc(r.category)}</div></td>
    <td class="num muted">${esc(money(r.typical))}</td>
    <td class="num">${r.charged ? esc(money(r.amount)) : '<span class="flag">not seen</span>'}</td></tr>`).join('')
    + (repeats.length > shown.length ? `<tr class="emptyrow"><td colspan="3">and ${repeats.length - shown.length} more</td></tr>` : '')
    || '<tr class="emptyrow"><td colspan="3">No recurring charges yet. They show up once a merchant appears in three months.</td></tr>';

  $('monBigBody').innerHTML = largest(s.spend, 10).map((t) => `<tr data-search="${esc(t.merchant)}">
    <td class="date">${esc(shortDate(t.date))}</td><td><div class="m">${esc(t.merchant)}</div><div class="d">${esc(t.category)} · ${esc(t.account)}</div></td>
    <td class="num">${esc(money(t.amount))}</td></tr>`).join('') || '<tr class="emptyrow"><td colspan="3">No purchases this month.</td></tr>';
}
