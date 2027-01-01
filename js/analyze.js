// Pure analysis for the Insights tab: no DOM, so it can be tested on its own.
// Every function takes normalized transactions already scoped to the period.

import { ESSENTIALS, isCounted } from './config.js';

const sum = (list) => list.reduce((s, t) => s + t.amount, 0);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
export const isEssential = (category) => ESSENTIALS.includes(category);

/** Income, spending and investing per month, plus period totals. */
export function cashflow(txs, months) {
  const blank = () => ({ income: 0, spend: 0, essential: 0, discretionary: 0, invested: 0 });
  const by = Object.fromEntries(months.map((m) => [m, blank()]));
  const total = blank();
  for (const t of txs) {
    const row = by[t.month] || (by[t.month] = blank());
    const add = (k, v) => { row[k] += v; total[k] += v; };
    if (isCounted(t)) { add('spend', t.amount); add(isEssential(t.category) ? 'essential' : 'discretionary', t.amount); }
    else if (t.flowType === 'income') add('income', -t.amount);
    else if (t.flowType === 'investment') add('invested', t.amount);
  }
  total.net = total.income - total.spend;
  total.rate = total.income > 0 ? total.net / total.income : null;
  total.left = total.income - total.spend - total.invested;
  return { by, total };
}

/** Category x month grid of spending, biggest category first. */
export function categoryGrid(spend, months) {
  const rows = {};
  for (const t of spend) ((rows[t.category] ??= {})[t.month] = (rows[t.category][t.month] || 0) + t.amount);
  const active = months.filter((m) => spend.some((t) => t.month === m)).length || 1;
  const list = Object.entries(rows).map(([category, cells]) => {
    const values = months.map((m) => cells[m] || 0);
    const total = values.reduce((a, b) => a + b, 0);
    return { category, values, total, average: total / active, max: Math.max(0, ...values) };
  }).sort((a, b) => b.total - a.total);
  const monthTotals = months.map((_, i) => list.reduce((s, r) => s + r.values[i], 0));
  return { rows: list, monthTotals, total: monthTotals.reduce((a, b) => a + b, 0), active };
}

/** Merchants ranked by net spend. */
export function topMerchants(spend, limit = 15) {
  const by = {};
  for (const t of spend) {
    const m = (by[t.merchant] ??= { merchant: t.merchant, total: 0, count: 0, cats: {} });
    m.total += t.amount; if (t.amount > 0) m.count++;
    m.cats[t.category] = (m.cats[t.category] || 0) + t.amount;
  }
  return Object.values(by).filter((m) => m.total > 0)
    .map((m) => ({ ...m, category: Object.entries(m.cats).sort((a, b) => b[1] - a[1])[0][0] }))
    .sort((a, b) => b.total - a.total).slice(0, limit);
}

/**
 * Charges that repeat: the same merchant billed in at least three different
 * months for roughly the same amount (most charges within 20% of the median),
 * about once a month or less. Catches subscriptions, utilities, rent, insurance
 * and memberships without sweeping in the grocery store you visit weekly.
 */
export function recurring(spend, monthCount) {
  const by = {};
  for (const t of spend) if (t.amount > 0 && t.category !== 'Cash & ATM') (by[t.merchant] ??= []).push(t);
  const out = [];
  for (const [merchant, list] of Object.entries(by)) {
    const months = new Set(list.map((t) => t.month));
    if (months.size < 3 || list.length > months.size * 1.5) continue;
    const typical = median(list.map((t) => t.amount));
    const steady = list.filter((t) => Math.abs(t.amount - typical) <= typical * 0.2).length;
    if (steady / list.length < 0.6) continue;
    const total = sum(list);
    const last = list.reduce((a, b) => (a.date > b.date ? a : b));
    out.push({ merchant, category: last.category, months: months.size, count: list.length, typical, total, perMonth: total / Math.max(1, monthCount), lastDate: last.date });
  }
  return out.sort((a, b) => b.total - a.total);
}

/** Net spend per account. */
export function byAccount(spend) {
  const by = {};
  for (const t of spend) { const a = (by[t.account] ??= { account: t.account, total: 0, count: 0 }); a.total += t.amount; a.count++; }
  return Object.values(by).sort((a, b) => b.total - a.total);
}

const BUCKETS = [[0, 25, 'Under $25'], [25, 100, '$25 – $100'], [100, 500, '$100 – $500'], [500, 1000, '$500 – $1,000'], [1000, Infinity, '$1,000 and up']];
/** How much of the spending comes from small versus large purchases. */
export function sizeBuckets(spend) {
  const rows = BUCKETS.map(([lo, hi, label]) => ({ label, lo, hi, count: 0, total: 0 }));
  for (const t of spend) if (t.amount > 0) { const r = rows.find((b) => t.amount >= b.lo && t.amount < b.hi); r.count++; r.total += t.amount; }
  return rows;
}

/** Biggest single charges, leaving out merchants in `skip` (the recurring ones, which would otherwise fill the list with rent). */
export const largest = (spend, limit = 10, skip = new Set()) => spend.filter((t) => t.amount > 0 && !skip.has(t.merchant)).sort((a, b) => b.amount - a.amount).slice(0, limit);

/** For the costliest month: which categories ran furthest above their own monthly average. */
export function peakDrivers(grid, months) {
  if (!grid.rows.length) return null;
  const i = grid.monthTotals.indexOf(Math.max(...grid.monthTotals));
  const drivers = grid.rows.map((r) => ({ category: r.category, over: r.values[i] - r.average })).filter((d) => d.over > 0).sort((a, b) => b.over - a.over).slice(0, 2);
  return { month: months[i], total: grid.monthTotals[i], average: grid.total / grid.active, drivers };
}

// ------------------------------------------------------------ Monthly tab
export function shiftMonth(ym, n) {
  const i = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}
export const daysIn = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();

/** Running total of net spending by day of the month. */
function runningByDay(spend, days) {
  const daily = Array(days).fill(0);
  for (const t of spend) daily[Math.min(days, +t.date.slice(8, 10)) - 1] += t.amount;
  let run = 0;
  return { daily, cumulative: daily.map((v) => (run += v)) };
}

/**
 * Everything the Monthly tab shows for one month. `all` is every transaction
 * loaded, because the month is compared with the month before it and with the
 * "usual" month: the average of up to `span` earlier months that have data.
 */
export function monthStats(all, month, span = 6) {
  const txs = all.filter((t) => t.month === month);
  const spend = txs.filter(isCounted);
  const prev = shiftMonth(month, -1);
  const prevTxs = all.filter((t) => t.month === prev);
  const flow = cashflow(txs, [month]).total;
  const prevFlow = prevTxs.length ? cashflow(prevTxs, [prev]).total : null;

  const window = new Set(Array.from({ length: span }, (_, i) => shiftMonth(month, -(i + 1))));
  const base = all.filter((t) => isCounted(t) && window.has(t.month));
  const baseMonths = new Set(base.map((t) => t.month)).size;
  const usual = baseMonths ? sum(base) / baseMonths : null;

  const now = {}, was = {};
  for (const t of spend) now[t.category] = (now[t.category] || 0) + t.amount;
  for (const t of base) was[t.category] = (was[t.category] || 0) + t.amount / baseMonths;
  const categories = [...new Set([...Object.keys(now), ...Object.keys(was)])]
    .map((category) => ({ category, amount: now[category] || 0, usual: baseMonths ? was[category] || 0 : null }))
    .filter((c) => c.amount > 0.005 || c.usual > 0.005)
    .sort((a, b) => b.amount - a.amount || b.usual - a.usual);

  const days = daysIn(month);
  const { daily, cumulative } = runningByDay(spend, days);
  const dayItems = Array.from({ length: days }, () => []);
  for (const t of spend) if (t.amount > 0) dayItems[Math.min(days, +t.date.slice(8, 10)) - 1].push(t);
  dayItems.forEach((list) => list.sort((a, b) => b.amount - a.amount));
  const prevRun = prevTxs.length ? runningByDay(prevTxs.filter(isCounted), daysIn(prev)).cumulative : null;

  const lastDay = txs.reduce((d, t) => Math.max(d, +t.date.slice(8, 10)), 0);
  const purchases = spend.filter((t) => t.amount > 0);
  return {
    month, prev, txs, spend, flow, prevFlow, usual, baseMonths, categories,
    days, daily, cumulative, dayItems, prevRun, lastDay,
    purchases: purchases.length, biggest: purchases.reduce((a, b) => (!a || b.amount > a.amount ? b : a), null),
    spendDays: daily.filter((v) => v > 0).length,
  };
}

/**
 * Recurring charges as they stand in one month: what was billed, and which
 * ones were expected (billed in both of the two months before) but have not
 * shown up. Only looks at history up to and including that month.
 */
export function recurringInMonth(allSpend, month) {
  const upTo = allSpend.filter((t) => t.month <= month);
  const recent = new Set([shiftMonth(month, -1), shiftMonth(month, -2)]);
  const out = [];
  for (const r of recurring(upTo, 1)) {
    const mine = upTo.filter((t) => t.merchant === r.merchant && t.amount > 0);
    const amount = sum(mine.filter((t) => t.month === month));
    if (amount > 0) out.push({ ...r, amount, charged: true });
    else if ([...recent].every((m) => mine.some((t) => t.month === m))) out.push({ ...r, amount: 0, charged: false });
  }
  return out.sort((a, b) => b.charged - a.charged || b.typical - a.typical);
}
