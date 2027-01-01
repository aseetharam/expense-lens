// Expense Lens — UI wiring. State lives in memory + IndexedDB; every view is
// re-derived from `state.transactions` and the current filters.

import { APP_VERSION, CATEGORIES, FLOWS, isCounted } from './config.js';
import { parseFile } from './parse.js';
import {
  buildTransactions, dedupe, detectPairs, suggestAccount, matchKnownAccount, applyTarget, classify, matchRule,
  cleanMerchant, merchantName, NON_SPEND,
} from './normalize.js';
import { loadState, saveState, emptyState, loadSettings, saveSettings } from './store.js';
import { api, syncNow, pullOnly } from './sync.js';
import { renderTrend, renderMix, money, monthLabel, css } from './charts.js';
import { renderInsights } from './insights.js';
import { renderMonthly } from './monthly.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = (list) => list.reduce((s, t) => s + t.amount, 0);
const SAMPLE_FILES = ['rewards-visa-2025.csv', 'cashback-card-2025.csv', 'travel-card-2025.csv', 'checking-2025.csv', 'savings-2025.csv'];
const PAGE = 100;

let state = emptyState();
let settings = loadSettings();
let colors = new Map();     // category -> CSS color (stable until the data changes)
let pending = [];           // files waiting in the import preview
let ruleDraft = null;       // rule being edited in the rule dialog
const filter = { tab: 'overview', pick: null, year: 'all', month: null, category: null, view: 'spend', account: '', search: '', sort: 'date', asc: false, limit: PAGE };

// ------------------------------------------------------------------ helpers
let toastTimer;
function toast(message, action, onAction, ms = 6000) {
  const el = $('toast');
  el.innerHTML = `<span>${esc(message)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action;
    b.onclick = () => { el.hidden = true; onAction(); };
    el.appendChild(b);
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

async function persist() {
  try { await saveState(state); } catch (e) { toast('Could not save to this device: ' + e.message); }
}

const targetOptions = (selected) => `<optgroup label="Spending">${CATEGORIES.map((c) => `<option${c === selected ? ' selected' : ''}>${esc(c)}</option>`).join('')}</optgroup>`
  + [['Money in', (c) => NON_SPEND[c] === 'income'], ['Not spending', (c) => NON_SPEND[c] !== 'income']].map(([label, keep]) =>
    `<optgroup label="${label}">${Object.keys(NON_SPEND).filter(keep).map((c) => `<option${c === selected ? ' selected' : ''}>${esc(c)}</option>`).join('')}</optgroup>`).join('');

/** Fixed color per category: the seven biggest (over all data) take slots 1-7 in order; the rest share gray. */
function assignColors() {
  const totals = {};
  for (const t of state.transactions) if (isCounted(t) && t.category !== 'Other') totals[t.category] = (totals[t.category] || 0) + t.amount;
  const top = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([c]) => c);
  colors = new Map(top.map((c, i) => [c, `var(--s${i + 1})`]));
}
const colorOf = (cat) => colors.get(cat) || 'var(--s-rest)';
const resolved = (cssVar) => css(cssVar.slice(4, -1));

// --------------------------------------------------------------- derivation
function years() {
  const count = {};
  for (const t of state.transactions) count[t.date.slice(0, 4)] = (count[t.date.slice(0, 4)] || 0) + 1;
  return Object.entries(count).sort((a, b) => b[0].localeCompare(a[0]));
}
const inYear = (t) => filter.year === 'all' || t.date.startsWith(filter.year);
const monthly = () => filter.tab === 'monthly';
/** Rows the table and the summary strip work from: one month on the Monthly tab, otherwise the selected year. */
const scope = () => (monthly() ? state.transactions.filter((t) => t.month === filter.pick) : state.transactions.filter(inYear));
const dataMonths = () => [...new Set(state.transactions.map((t) => t.month))].sort();

function monthAxis(list) {
  if (filter.year !== 'all') return Array.from({ length: 12 }, (_, i) => `${filter.year}-${String(i + 1).padStart(2, '0')}`);
  const ms = [...new Set(list.map((t) => t.month))].sort();
  if (!ms.length) return [];
  const out = [];
  let [y, m] = ms[0].split('-').map(Number);
  const last = ms[ms.length - 1];
  for (let guard = 0; guard < 240; guard++) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    out.push(k);
    if (k === last) break;
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

function groupSum(list, key) {
  const out = {};
  for (const t of list) out[t[key]] = (out[t[key]] || 0) + t.amount;
  return out;
}

// ------------------------------------------------------------------- render
function render() {
  const has = state.transactions.length > 0;
  $('empty').hidden = has;
  $('dash').hidden = !has;
  renderYearSelect();
  renderSyncState();
  if (!has) return;

  if (monthly()) return renderMonthTab();
  $('tableTitle').textContent = 'Transactions';
  const scoped = state.transactions.filter(inYear);
  const spend = scoped.filter(isCounted);
  const months = monthAxis(spend);
  const byMonth = groupSum(spend, 'month');
  const active = months.filter((m) => byMonth[m] > 0);
  const total = sum(spend);
  const average = active.length ? total / active.length : 0;

  renderFilters();
  const insights = filter.tab === 'insights';
  showTab();
  renderExcluded(scoped);
  renderTable(scoped);
  if (insights) {
    // Charts are only drawn for the visible tab: Chart.js cannot size a hidden canvas.
    const go = (change) => { Object.assign(filter, change, { limit: PAGE }); render(); scrollToTable(); };
    renderInsights({
      scoped, spend, months,
      on: { month: (m) => go({ month: m, category: null, view: 'spend' }) }, // other clicks are delegated in wire()
    });
    return;
  }
  renderKpis(spend, total, average, active, byMonth);

  // Trend: follows the category filter (when it is a spending category).
  const catFilter = filter.category && !NON_SPEND[filter.category] ? filter.category : null;
  const trendBy = catFilter ? groupSum(spend.filter((t) => t.category === catFilter), 'month') : byMonth;
  const trendAvg = catFilter ? (active.length ? months.reduce((s, m) => s + (trendBy[m] || 0), 0) / active.length : 0) : average;
  $('trendTitle').textContent = catFilter ? `Monthly spending · ${catFilter}` : 'Monthly spending';
  renderTrend($('trendChart'), {
    months, values: months.map((m) => Math.max(0, trendBy[m] || 0)), selected: filter.month, average: trendAvg,
    onPick: (m) => { filter.month = filter.month === m ? null : m; filter.limit = PAGE; render(); },
  });

  renderCategories(spend);
  renderMixChart(spend, months);
}

function showTab() {
  document.querySelectorAll('#tabs button').forEach((b) => { const on = b.dataset.tab === filter.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $('tabOverview').hidden = filter.tab !== 'overview';
  $('tabInsights').hidden = filter.tab !== 'insights';
  $('tabMonthly').hidden = !monthly();
  if (monthly()) $('yearSel').hidden = true; // the month picker takes its place
}

/** Monthly tab: everything, table included, follows the picked month instead of the year. */
function renderMonthTab() {
  const months = dataMonths();
  if (!months.includes(filter.pick)) {
    const inYr = months.filter((m) => filter.year === 'all' || m.startsWith(filter.year));
    filter.pick = inYr[inYr.length - 1] || months[months.length - 1];
  }
  renderFilters();
  showTab();
  const scoped = scope();
  $('tableTitle').textContent = `Transactions · ${monthLabel(filter.pick, true)}`;
  renderExcluded(scoped);
  renderTable(scoped);
  renderMonthly({ all: state.transactions, month: filter.pick, dataMonths: months, on: { pick: pickMonth } });
}
function pickMonth(m) { filter.pick = m; filter.limit = PAGE; render(); }

function renderYearSelect() {
  const ys = years();
  const sel = $('yearSel');
  sel.hidden = !ys.length;
  if (filter.year !== 'all' && !ys.some(([y]) => y === filter.year)) filter.year = 'all';
  sel.innerHTML = ys.map(([y]) => `<option value="${y}"${y === filter.year ? ' selected' : ''}>${y}</option>`).join('')
    + (ys.length > 1 ? `<option value="all"${filter.year === 'all' ? ' selected' : ''}>All years</option>` : '');
  if (ys.length === 1) filter.year = ys[0][0];
}

function renderKpis(spend, total, average, active, byMonth) {
  const refunds = -sum(spend.filter((t) => t.flowType === 'refund'));
  const peak = active.slice().sort((a, b) => byMonth[b] - byMonth[a])[0];
  const byCat = Object.entries(groupSum(spend, 'category')).sort((a, b) => b[1] - a[1]);
  const [topCat, topAmt] = byCat[0] || ['—', 0];
  const tiles = [
    ['Total spend', money(total, 0), `${spend.length.toLocaleString()} transactions${refunds > 0 ? ` · net of ${money(refunds, 0)} refunds` : ''}`],
    ['Average per month', money(average, 0), `across ${active.length} month${active.length === 1 ? '' : 's'} with spending`],
    ['Highest month', peak ? new Date(+peak.slice(0, 4), +peak.slice(5, 7) - 1, 1).toLocaleDateString(undefined, filter.year === 'all' ? { month: 'short', year: 'numeric' } : { month: 'long' }) : '—', peak ? `${money(byMonth[peak], 0)} · ${average ? Math.round((byMonth[peak] / average - 1) * 100) : 0}% above average` : ''],
    ['Top category', topCat, total > 0 ? `${money(topAmt, 0)} · ${Math.round((topAmt / total) * 100)}% of spend` : ''],
  ];
  $('kpis').innerHTML = tiles.map(([label, value, sub]) => `<div class="kpi"><div class="label">${esc(label)}</div><div class="value" title="${esc(value)}">${esc(value)}</div><div class="sub">${esc(sub)}</div></div>`).join('');
}

function renderFilters() {
  const chips = [];
  if (filter.month && !monthly()) chips.push(['month', 'Month', monthLabel(filter.month, true)]);
  if (filter.category) chips.push(['category', 'Category', filter.category]);
  const el = $('filters');
  el.hidden = !chips.length;
  el.innerHTML = chips.map(([k, label, v]) => `<button class="chip" data-clear="${k}" title="Remove filter">${label}: <b>${esc(v)}</b><span class="x">×</span></button>`).join('')
    + (chips.length > 1 ? '<button class="linkbtn" data-clear="all">Clear all</button>' : '');
}

function renderCategories(spend) {
  const list = filter.month ? spend.filter((t) => t.month === filter.month) : spend;
  const total = sum(list);
  const rows = Object.entries(groupSum(list, 'category')).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  $('catTitle').textContent = filter.month ? `Where it went · ${monthLabel(filter.month, true)}` : 'Where it went';
  $('catSub').textContent = `${money(total)} total · click a category to drill in`;
  $('catList').innerHTML = rows.length ? rows.map(([cat, amt]) => {
    const pct = total > 0 ? (amt / total) * 100 : 0;
    const cls = filter.category ? (filter.category === cat ? ' on' : ' dim') : '';
    return `<button class="catrow${cls}" data-cat="${esc(cat)}" title="${esc(cat)}: ${esc(money(amt))} (${pct.toFixed(1)}%)">
      <span class="name"><span class="sw" style="background:${colorOf(cat)}"></span><span>${esc(cat)}</span></span>
      <span class="track"><span class="fill" style="width:${Math.max(0, (amt / max) * 100).toFixed(2)}%;display:block"></span></span>
      <span class="amt">${esc(money(amt))}</span><span class="pct">${pct.toFixed(1)}%</span>
    </button>`;
  }).join('') : '<p class="muted small">No spending in this period.</p>';
}

function renderMixChart(spend, months) {
  const named = [...colors.keys()];
  const cell = {};
  for (const t of spend) {
    const k = named.includes(t.category) ? t.category : '__rest';
    ((cell[k] ??= {})[t.month] ??= {})[t.category] = (cell[k][t.month][t.category] || 0) + t.amount;
  }
  const monthSum = (k, m) => Object.values(cell[k]?.[m] || {}).reduce((a, b) => a + b, 0);
  const series = named.filter((c) => cell[c]).map((c) => ({ name: c, key: c, color: resolved(colorOf(c)), values: months.map((m) => monthSum(c, m)) }));
  if (cell.__rest) {
    series.push({
      name: 'Everything else', key: null, color: css('--s-rest'), values: months.map((m) => monthSum('__rest', m)),
      parts: months.map((m) => Object.entries(cell.__rest[m] || {}).sort((a, b) => b[1] - a[1])),
    });
  }
  $('mixLegend').innerHTML = series.map((s) => `<span><span class="sw" style="background:${s.color}"></span>${esc(s.name)}</span>`).join('');
  renderMix($('mixChart'), {
    months, series,
    onPick: (m, s) => { filter.month = m; filter.category = s.key; filter.view = 'spend'; filter.limit = PAGE; render(); scrollToTable(); },
  });
}

function renderExcluded(scoped) {
  const groups = Object.keys(NON_SPEND).map((cat) => {
    const list = scoped.filter((t) => t.flowType === NON_SPEND[cat] && t.category === cat);
    // Count each movement once: the outgoing leg (or the incoming one when only that side was imported).
    const out = list.filter((t) => t.amount > 0), inn = list.filter((t) => t.amount < 0);
    const moved = NON_SPEND[cat] === 'income' ? -sum(list) : cat === 'Investments' ? sum(list) : Math.max(sum(out), -sum(inn));
    return { cat, n: list.length, moved, paid: sum(out), back: -sum(inn) || 0 };
  }).filter((g) => g.n);
  const labels = {
    'Card Payment': 'card payments', Transfer: 'transfers between accounts', Income: 'income & deposits',
    'Dividends & Interest': 'dividends & interest', 'Cashback & Rewards': 'cashback & rewards', 'Other Income': 'other income', Investments: 'net invested',
  };
  const text = (g) => g.cat === 'Reimbursable'
    ? `<b>${esc(money(g.paid, 0))}</b> work expenses, <b>${esc(money(g.back, 0))}</b> reimbursed (${g.n} row${g.n === 1 ? '' : 's'})`
    : `<b>${esc(money(g.moved, 0))}</b> ${labels[g.cat]} (${g.n} row${g.n === 1 ? '' : 's'})`;
  $('excluded').innerHTML = groups.length
    ? '<span>Not counted as spending:</span>' + groups.map((g) => `<button class="linkbtn" data-excluded="${esc(g.cat)}">${text(g)}</button>`).join('')
    : '';
}

function tableRows(scoped) {
  const q = filter.search.trim().toLowerCase();
  let list = scoped.filter((t) => (filter.view === 'all' || (filter.view === 'spend') === isCounted(t))
    && (monthly() || !filter.month || t.month === filter.month)
    && (!filter.category || t.category === filter.category)
    && (!filter.account || t.account === filter.account)
    && (!q || `${t.merchant} ${t.description} ${t.category} ${t.account} ${t.date} ${Math.abs(t.amount).toFixed(2)}`.toLowerCase().includes(q)));
  const k = filter.sort, dir = filter.asc ? 1 : -1;
  list.sort((a, b) => (k === 'amount' ? a.amount - b.amount : String(a[k]).localeCompare(String(b[k]))) * dir || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return list;
}

function renderTable(scoped) {
  const accounts = [...new Set(state.transactions.map((t) => t.account))].sort();
  if (filter.account && !accounts.includes(filter.account)) filter.account = '';
  $('acctSel').innerHTML = '<option value="">All accounts</option>' + accounts.map((a) => `<option${a === filter.account ? ' selected' : ''}>${esc(a)}</option>`).join('');
  document.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.view === filter.view));
  document.querySelectorAll('th button').forEach((b) => { b.classList.toggle('sorted', b.dataset.sort === filter.sort); b.classList.toggle('asc', filter.asc); });

  const list = tableRows(scoped);
  const net = sum(list);
  $('tableSub').textContent = `${list.length.toLocaleString()} transaction${list.length === 1 ? '' : 's'} · ${filter.view === 'spend' ? money(net) + ' net spend' : money(list.reduce((s, t) => s + Math.abs(t.amount), 0)) + ' total volume'}`;
  const showYear = filter.year === 'all';
  $('txBody').innerHTML = list.length ? list.slice(0, filter.limit).map((t) => {
    const d = new Date(+t.date.slice(0, 4), +t.date.slice(5, 7) - 1, +t.date.slice(8, 10));
    const date = d.toLocaleDateString(undefined, showYear ? { month: 'short', day: 'numeric', year: '2-digit' } : { month: 'short', day: 'numeric' });
    const amt = t.amount < 0 ? `<span class="in">+${esc(money(-t.amount))}</span>` : esc(money(t.amount));
    return `<tr data-id="${esc(t.id)}" class="${isCounted(t) ? '' : 'excluded-row'}">
      <td class="date">${esc(date)}</td>
      <td><div class="m">${esc(t.merchant)}${t.flowType === 'refund' ? '<span class="tag">refund</span>' : ''}${t.locked ? '<span class="tag" title="Set by hand — rules will not change it">manual</span>' : ''}</div><div class="d" title="${esc(t.description)}">${esc(t.description)}</div></td>
      <td><select aria-label="Category for ${esc(t.merchant)}">${targetOptions(t.category)}</select></td>
      <td class="hide-sm">${esc(t.account)}</td>
      <td class="num">${amt}</td></tr>`;
  }).join('') : '<tr class="emptyrow"><td colspan="5">No transactions match these filters.</td></tr>';
  $('btnMore').hidden = list.length <= filter.limit;
  $('btnMore').textContent = `Show more (${(list.length - filter.limit).toLocaleString()} left)`;
}

function renderSyncState(kind, label) {
  const dot = $('syncDot');
  dot.className = 'dot' + (kind ? ' ' + kind : state.lastSync ? ' ok' : '');
  $('syncLabel').textContent = label || 'Sync';
  $('btnSync').title = !settings.url ? 'Connect your Google Sheet in Settings'
    : state.lastSync ? `Last synced ${new Date(state.lastSync).toLocaleString()}` : 'Sync with your Google Sheet';
}

const scrollToTable = () => $('tableCard').scrollIntoView({ behavior: 'smooth', block: 'start' });

// -------------------------------------------------------------- data changes
function dataChanged() {
  assignColors();
  render();
  return persist();
}

function setCategory(tx, target) {
  if (tx.category === target) return;
  applyTarget(tx, target);
  tx.locked = true;
  tx.updatedAt = Date.now();
  const keyword = suggestKeyword(tx);
  dataChanged();
  toast(`${tx.merchant} → ${target}`, `Always do this for “${keyword}”…`, () => openRuleDialog({ keyword, category: target }), 9000);
}

function suggestKeyword(tx) {
  const d = tx.description.toUpperCase().replace(/\s+/g, ' ');
  const words = cleanMerchant(tx.description).toUpperCase().split(' ').filter(Boolean);
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    const k = words.slice(0, n).join(' ');
    if (k.length >= 3 && d.includes(k)) return k;
  }
  return d.split(' ').slice(0, 2).join(' ');
}

const ruleMatches = (keyword) => {
  const k = keyword.toUpperCase().replace(/\s+/g, ' ').trim();
  return k ? state.transactions.filter((t) => t.description.toUpperCase().replace(/\s+/g, ' ').includes(k)) : [];
};

/**
 * Create or update a rule. A rule sets a category, a merchant name, or both;
 * pass undefined for the one to leave as it is. Matching rows are updated now.
 * Returns the number of rows changed. `quiet` skips saving and the toast (used by imports).
 */
function saveRule({ id, keyword, category, merchant }, quiet = false) {
  const k = keyword.toUpperCase().replace(/\s+/g, ' ').trim();
  if (!k) return 0;
  const now = Date.now();
  let rule = state.rules.find((r) => r.id === id) || state.rules.find((r) => r.keyword === k);
  const next = { category: category ?? rule?.category ?? '', merchant: (merchant ?? rule?.merchant ?? '').trim().slice(0, 48) };
  if (!next.category && !next.merchant) return 0;
  if (rule) Object.assign(rule, { keyword: k, ...next, updatedAt: now });
  else state.rules.push((rule = { id: 'r_' + now.toString(36) + Math.random().toString(36).slice(2, 8), keyword: k, ...next, updatedAt: now }));
  let n = 0;
  for (const t of ruleMatches(k)) {
    let changed = false;
    if (next.category && matchRule(t.description, state.rules) === rule) { // unless a longer rule owns this one
      if (t.category !== next.category) { applyTarget(t, next.category); changed = true; }
      t.locked = false; // the rule now speaks for this merchant
    }
    const name = merchantName(t.description, state.rules);
    if (t.merchant !== name) { t.merchant = name; changed = true; }
    if (changed) { t.updatedAt = now; n++; }
  }
  if (!quiet) { dataChanged(); toast(`Rule saved · ${n} transaction${n === 1 ? '' : 's'} updated`); }
  return n;
}

/** Rules from a TSV/CSV file with a "keyword" column and "merchant" and/or "category" columns. */
async function importRules(file) {
  const table = globalThis.Papa.parse((await file.text()).replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' }).data;
  const header = (table[0] || []).map((h) => String(h).trim().toLowerCase());
  const k = header.indexOf('keyword'), m = header.indexOf('merchant'), c = header.indexOf('category');
  if (k < 0 || (m < 0 && c < 0)) { toast('That file needs a “keyword” column and a “merchant” or “category” column in its first row.'); return; }
  const cell = (row, i) => (i < 0 ? '' : String(row[i] ?? '').trim());
  let rules = 0, rows = 0, skipped = 0;
  for (const row of table.slice(1)) {
    const keyword = cell(row, k), merchant = cell(row, m);
    let category = cell(row, c);
    if (category && !CATEGORIES.includes(category) && !NON_SPEND[category]) category = '';
    if (keyword.length < 2 || (!merchant && !category)) { skipped++; continue; }
    rows += saveRule({ keyword, merchant: merchant || undefined, category: category || undefined }, true);
    rules++;
  }
  dataChanged(); renderRules();
  toast(`${rules} rule${rules === 1 ? '' : 's'} imported · ${rows} transaction${rows === 1 ? '' : 's'} updated${skipped ? ` · ${skipped} line${skipped === 1 ? '' : 's'} skipped` : ''}`);
}

/** Recompute every row's merchant name from its description (your rules, then the built-in names). */
function refreshNames() {
  const todo = state.transactions.filter((t) => merchantName(t.description, state.rules) !== t.merchant);
  if (!todo.length) { toast('Every merchant name is already up to date.'); return; }
  const eg = todo.slice(0, 3).map((t) => `${t.merchant} → ${merchantName(t.description, state.rules)}`).join('\n');
  if (!confirm(`${todo.length.toLocaleString()} of ${state.transactions.length.toLocaleString()} rows will get a new merchant name, for example:\n\n${eg}\n\nNames you typed by hand in the Sheet for these rows will be replaced. Continue?`)) return;
  const now = Date.now();
  for (const t of todo) { t.merchant = merchantName(t.description, state.rules); t.updatedAt = now; }
  dataChanged();
  toast(`${todo.length.toLocaleString()} merchant name${todo.length === 1 ? '' : 's'} updated`);
}

function deleteRule(id) {
  const rule = state.rules.find((r) => r.id === id);
  if (!rule) return;
  const now = Date.now();
  state.rules = state.rules.filter((r) => r.id !== id);
  state.tombstones[id] = now;
  for (const t of ruleMatches(rule.keyword)) {
    const name = merchantName(t.description, state.rules);
    if (t.merchant !== name) { t.merchant = name; t.updatedAt = now; }
    if (t.locked || !rule.category) continue;
    const before = t.category;
    classify(t, state.rules, state.accounts[t.account] || 'credit');
    if (t.category !== before) t.updatedAt = now;
  }
  detectPairs(state.transactions, state.accounts);
  dataChanged();
}

// ------------------------------------------------------------------- import
async function handleFiles(files) {
  files = [...files];
  if (!files.length) return;
  if (!globalThis.Papa) { toast('The CSV library has not loaded yet — check your connection and reload.'); return; }
  toast(`Reading ${files.length} file${files.length > 1 ? 's' : ''}…`, null, null, 60000);
  pending = [];
  for (const file of files) {
    try {
      const parsed = await parseFile(file);
      pending.push({ name: file.name, parsed, opts: { ...parsed.guess } });
    } catch (e) {
      pending.push({ name: file.name, error: e.message || String(e) });
    }
  }
  $('toast').hidden = true;
  // If the rows already exist under another label, reuse that label so duplicates are caught.
  for (const p of pending) {
    if (!p.parsed) continue;
    // ...or, for a new month with no overlapping rows, match the file name to an account you already have.
    const known = suggestAccount(state.transactions, buildTransactions(p.parsed, p.opts, state.rules))
      || matchKnownAccount(p.opts.account, Object.keys(state.accounts));
    if (known) { p.opts.account = known; p.known = true; }
    // Reuse what worked last time for this account: its type and its sign convention.
    if (state.accounts[p.opts.account]) p.opts.accountKind = state.accounts[p.opts.account];
    const remembered = state.profiles?.[p.opts.account];
    if (remembered && p.parsed.needsSign && typeof remembered.positiveIsOut === 'boolean') p.opts.positiveIsOut = remembered.positiveIsOut;
  }
  buildImportDialog();
  $('dlgImport').showModal();
}

function previewAll() {
  const pool = state.transactions.slice();
  let fresh = 0, dupes = 0;
  for (const p of pending) {
    if (!p.parsed) continue;
    p.txs = buildTransactions(p.parsed, { ...p.opts, account: p.opts.account.trim() || 'Account' }, state.rules);
    const r = dedupe(pool, p.txs);
    p.fresh = r.fresh; p.dupes = r.dupes.length;
    pool.push(...r.fresh);
    fresh += r.fresh.length; dupes += r.dupes.length;
  }
  return { fresh, dupes };
}

function fileStats(p) {
  const dates = p.txs.map((t) => t.date).sort();
  const range = (iso) => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const spend = p.txs.filter(isCounted);
  const moved = p.txs.filter((t) => t.flowType === 'payment' || t.flowType === 'transfer' || t.flowType === 'investment').length;
  const income = p.txs.filter((t) => t.flowType === 'income').length;
  return `${p.txs.length} rows · ${range(dates[0])} – ${range(dates[dates.length - 1])} · <b>${esc(money(sum(spend)))}</b> spending in ${spend.length} rows`
    + (moved ? ` · ${moved} payments/transfers excluded` : '') + (income ? ` · ${income} income rows excluded` : '')
    + (p.dupes ? ` · <b>${p.dupes} already imported</b> (will be skipped)` : '')
    + (state.accounts[p.opts.account.trim()] ? ` · adds to <b>${esc(p.opts.account.trim())}</b>, which has ${state.transactions.filter((t) => t.account === p.opts.account.trim()).length.toLocaleString()} rows` : ' · new account');
}

function fileSample(p) {
  const pick = [...p.txs.filter((t) => t.amount > 0).slice(0, 3), ...p.txs.filter((t) => t.amount < 0).slice(0, 2)];
  return `<table><thead><tr><th>Date</th><th>Description</th><th>Read as</th><th class="num">Amount</th></tr></thead><tbody>${pick.map((t) =>
    `<tr><td class="date">${t.date}</td><td>${esc(t.description.slice(0, 44))}</td><td>${esc(FLOWS[t.flowType].label)}${isCounted(t) ? ' · ' + esc(t.category) : ''}</td><td class="num">${t.amount < 0 ? '+' + esc(money(-t.amount)) : esc(money(t.amount))}</td></tr>`).join('')}</tbody></table>`;
}

function buildImportDialog() {
  previewAll();
  const known = Object.keys(state.accounts);
  $('importBody').innerHTML = `<datalist id="acctNames">${known.map((a) => `<option value="${esc(a)}">`).join('')}</datalist>` + pending.map((p, i) => {
    if (p.error) return `<div class="filecard err"><div class="fname">${esc(p.name)}</div><div class="note warn">${esc(p.error)}</div></div>`;
    const o = p.opts;
    return `<div class="filecard" data-i="${i}">
      <div class="fname">${esc(p.name)}</div>
      <div class="opts">
        <label>Account / card name<input class="control" data-k="account" value="${esc(o.account)}" list="acctNames" autocomplete="off"></label>
        <label>Account type<select class="control" data-k="accountKind">
          <option value="credit"${o.accountKind === 'credit' ? ' selected' : ''}>Credit card</option>
          <option value="bank"${o.accountKind === 'bank' ? ' selected' : ''}>Checking / debit / savings</option></select></label>
        ${p.parsed.needsSign ? `<label>A positive amount means<select class="control" data-k="positiveIsOut">
          <option value="1"${o.positiveIsOut ? ' selected' : ''}>money out (purchase)</option>
          <option value="0"${o.positiveIsOut ? '' : ' selected'}>money in (payment / deposit)</option></select></label>` : ''}
        ${p.parsed.needsYear ? `<label>Statement year<input class="control" data-k="year" type="number" min="2000" max="2100" value="${o.year}"></label>` : ''}
      </div>
      <div class="note stats">${fileStats(p)}</div>
      <div class="sample">${fileSample(p)}</div>
      ${p.parsed.warnings.map((w) => `<div class="note warn">${esc(w)}</div>`).join('')}
    </div>`;
  }).join('');
  updateImportSummary();
}

function updateImportSummary() {
  const { fresh, dupes } = previewAll();
  document.querySelectorAll('#importBody .filecard[data-i]').forEach((card) => {
    const p = pending[+card.dataset.i];
    card.querySelector('.stats').innerHTML = fileStats(p);
    card.querySelector('.sample').innerHTML = fileSample(p);
  });
  $('importSummary').textContent = `${fresh.toLocaleString()} new transaction${fresh === 1 ? '' : 's'}${dupes ? ` · ${dupes.toLocaleString()} duplicates skipped` : ''}`;
  $('btnDoImport').disabled = fresh === 0;
}

function commitImport() {
  const { fresh, dupes } = previewAll();
  for (const p of pending) {
    if (!p.parsed) continue;
    const name = p.opts.account.trim() || 'Account';
    state.accounts[name] = p.opts.accountKind;
    if (p.parsed.needsSign) (state.profiles ??= {})[name] = { positiveIsOut: !!p.opts.positiveIsOut };
    for (const t of p.fresh) { delete state.tombstones[t.id]; state.transactions.push(t); }
  }
  const flagged = detectPairs(state.transactions, state.accounts);
  pending = [];
  const ys = years().sort((a, b) => b[1] - a[1]);
  if (ys.length && (filter.year === 'all' || !ys.some(([y]) => y === filter.year))) filter.year = ys.length > 1 ? ys[0][0] : ys[0][0];
  dataChanged();
  toast(`Imported ${fresh.toLocaleString()} transactions${dupes ? ` · ${dupes} duplicates skipped` : ''}${flagged ? ` · ${flagged} more matched as transfers/payments` : ''}`);
}

async function loadSample() {
  try {
    const files = await Promise.all(SAMPLE_FILES.map(async (n) => {
      const res = await fetch(`sample-data/${n}`);
      if (!res.ok) throw new Error(n);
      return new File([await res.text()], n, { type: 'text/csv' });
    }));
    handleFiles(files);
  } catch { toast('Could not load the sample statements.'); }
}

// --------------------------------------------------------------------- sync
async function runSync(fn, okMessage) {
  if (!settings.url || !settings.token) { openSettings(); toast('Connect your Google Sheet first.'); return; }
  renderSyncState('busy', 'Syncing…');
  $('btnSync').disabled = true;
  try {
    const before = state.transactions.length;
    const result = await fn();
    state = result.state || result;
    detectPairs(state.transactions, state.accounts);
    if (filter.year === 'all' || !years().some(([y]) => y === filter.year)) filter.year = years().sort((a, b) => b[1] - a[1])[0]?.[0] || 'all';
    await dataChanged();
    const diff = state.transactions.length - before;
    toast(okMessage + (diff > 0 ? ` · ${diff} new from the Sheet` : ''));
    renderSyncState('ok');
  } catch (e) {
    renderSyncState('err');
    toast(e.message || 'Sync failed.', null, null, 9000);
  } finally {
    $('btnSync').disabled = false;
    renderSettingsInfo();
  }
}

// ------------------------------------------------------------------ dialogs
function openSettings() {
  $('setUrl').value = settings.url;
  $('setToken').value = settings.token;
  $('setStatus').textContent = '';
  renderSettingsInfo();
  $('dlgSettings').showModal();
}

function renderSettingsInfo() {
  $('lastSync').textContent = state.lastSync ? `Last synced ${new Date(state.lastSync).toLocaleString()}.` : 'Not synced yet.';
  const counts = {};
  for (const t of state.transactions) counts[t.account] = (counts[t.account] || 0) + 1;
  $('acctManage').innerHTML = Object.entries(counts).sort().map(([a, n]) =>
    `<div class="acct"><span>${esc(a)} <span class="muted small">· ${n.toLocaleString()} rows · ${state.accounts[a] === 'bank' ? 'bank' : 'credit card'}</span></span><button class="btn danger" type="button" data-remove="${esc(a)}">Remove</button></div>`).join('')
    || '<p class="muted small">Nothing imported yet.</p>';
  $('appInfo').textContent = `Expense Lens ${APP_VERSION} · ${state.transactions.length.toLocaleString()} transactions and ${state.rules.length} rules stored in this browser.`;
}

function readSettingsForm() {
  settings = { url: $('setUrl').value.trim(), token: $('setToken').value.trim() };
  saveSettings(settings);
  renderSyncState();
}

function renderRules() {
  $('rulesList').innerHTML = state.rules.length ? state.rules.slice().sort((a, b) => a.keyword.localeCompare(b.keyword)).map((r) =>
    `<div class="rule" data-id="${esc(r.id)}"><code title="${esc(r.keyword)}">${esc(r.keyword)}</code><input class="control" type="text" value="${esc(r.merchant || '')}" placeholder="Name as is" aria-label="Merchant name for ${esc(r.keyword)}" autocomplete="off" spellcheck="false"><select class="control" aria-label="Category for ${esc(r.keyword)}">${ruleOptions(r.category)}</select><button class="btn danger" type="button" data-del>Delete</button></div>`).join('')
    : '<p class="muted small">No rules yet. Change a category in the table and choose “Always do this…”, add one here, or import a file.</p>';
}

const ruleOptions = (category) => `<option value=""${category ? '' : ' selected'}>Category as is</option>${targetOptions(category || '')}`;

function openRuleDialog(draft) {
  ruleDraft = draft;
  const known = state.rules.find((r) => r.id === draft.id) || state.rules.find((r) => r.keyword === String(draft.keyword || '').toUpperCase().trim());
  $('ruleKeyword').value = draft.keyword || '';
  $('ruleMerchant').value = draft.merchant ?? known?.merchant ?? '';
  $('ruleCategory').innerHTML = ruleOptions(draft.category ?? known?.category ?? '');
  updateRuleMatches();
  $('dlgRule').showModal();
  $('ruleKeyword').focus();
}

function updateRuleMatches() {
  const k = $('ruleKeyword').value;
  const m = ruleMatches(k);
  const names = [...new Set(m.map((t) => t.merchant))].slice(0, 4).join(', ');
  $('ruleMatches').textContent = k.trim().length < 2 ? 'Type at least 2 characters.'
    : m.length ? `Matches ${m.length} existing transaction${m.length === 1 ? '' : 's'} (${names}${m.length > 4 ? '…' : ''}). They will be updated, and future uploads will follow the rule.`
      : 'No existing transactions match — the rule will apply to future uploads.';
  $('btnSaveRule').disabled = k.trim().length < 2 || (!$('ruleMerchant').value.trim() && !$('ruleCategory').value);
}

function exportCsv() {
  const cols = ['date', 'month', 'merchant', 'description', 'amount', 'account', 'category', 'flowType', 'source'];
  const rows = state.transactions.slice().sort((a, b) => a.date.localeCompare(b.date));
  const csv = globalThis.Papa.unparse({ fields: cols, data: rows.map((t) => cols.map((c) => t[c])) });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `expense-lens-${filter.year === 'all' ? 'all' : filter.year}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ------------------------------------------------------------------- events
function wire() {
  const pick = () => $('fileInput').click();
  $('btnUpload').onclick = pick;
  $('btnUpload2').onclick = (e) => { e.stopPropagation(); pick(); };
  $('dropZone').onclick = pick;
  $('dropZone').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
  $('fileInput').onchange = (e) => { handleFiles(e.target.files); e.target.value = ''; };
  $('btnSample').onclick = (e) => { e.stopPropagation(); loadSample(); };
  $('btnSample2').onclick = () => { $('dlgSettings').close(); loadSample(); };

  // Drag & drop anywhere on the page.
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { depth++; $('dragVeil').hidden = false; } });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('dragVeil').hidden = true; } });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; $('dragVeil').hidden = true; handleFiles(e.dataTransfer.files); });

  $('yearSel').onchange = (e) => { filter.year = e.target.value; filter.month = null; filter.limit = PAGE; render(); };
  $('filters').onclick = (e) => {
    const k = e.target.closest('[data-clear]')?.dataset.clear;
    if (!k) return;
    if (k === 'all' || k === 'month') filter.month = null;
    if (k === 'all' || k === 'category') { filter.category = null; if (filter.view === 'excluded') filter.view = 'spend'; }
    render();
  };
  $('tabs').onclick = (e) => {
    const tab = e.target.closest('[data-tab]')?.dataset.tab;
    if (!tab || tab === filter.tab) return;
    filter.tab = tab;
    render();
  };
  $('monSel').onchange = (e) => pickMonth(e.target.value);
  const step = (n) => { const ms = dataMonths(), i = ms.indexOf(filter.pick) + n; if (ms[i]) pickMonth(ms[i]); };
  $('monPrev').onclick = () => step(-1);
  $('monNext').onclick = () => step(1);
  $('tabMonthly').onclick = (e) => {
    const el = e.target.closest('[data-c], [data-search], [data-account]');
    if (!el) return;
    const go = (change) => { Object.assign(filter, change, { limit: PAGE }); render(); scrollToTable(); };
    if (el.dataset.c) go({ category: el.dataset.c, view: 'spend' });
    else if (el.dataset.search) { $('search').value = el.dataset.search; go({ search: el.dataset.search, category: null, view: 'spend' }); }
    else go({ account: el.dataset.account, category: null, view: 'spend' });
  };
  $('tabInsights').onclick = (e) => {
    const el = e.target.closest('[data-m], [data-search], [data-account]');
    if (!el) return;
    const go = (change) => { Object.assign(filter, change, { limit: PAGE }); render(); scrollToTable(); };
    if (el.dataset.acct) go({ month: el.dataset.m, category: null, account: el.dataset.acct, view: 'all' });
    else if (el.dataset.m) go({ month: el.dataset.m, category: el.dataset.c || null, view: 'spend' });
    else if (el.dataset.search) { $('search').value = el.dataset.search; go({ search: el.dataset.search, month: null, category: null, view: 'spend' }); }
    else go({ account: el.dataset.account, month: null, category: null, view: 'spend' });
  };
  $('catList').onclick = (e) => {
    const cat = e.target.closest('[data-cat]')?.dataset.cat;
    if (!cat) return;
    filter.category = filter.category === cat ? null : cat;
    filter.view = 'spend'; filter.limit = PAGE;
    render();
  };
  $('excluded').onclick = (e) => {
    const cat = e.target.closest('[data-excluded]')?.dataset.excluded;
    if (!cat) return;
    filter.category = cat; filter.view = 'excluded'; filter.limit = PAGE;
    render(); scrollToTable();
  };
  document.querySelector('.seg').onclick = (e) => {
    const v = e.target.dataset.view;
    if (!v) return;
    filter.view = v; filter.limit = PAGE;
    if (filter.category && (v === 'spend') === !!NON_SPEND[filter.category]) filter.category = null;
    render();
  };
  $('acctSel').onchange = (e) => { filter.account = e.target.value; filter.limit = PAGE; render(); };
  let searchTimer;
  $('search').oninput = (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { filter.search = e.target.value; filter.limit = PAGE; renderTable(scope()); }, 120);
  };
  document.querySelector('#txTable thead').onclick = (e) => {
    const k = e.target.dataset.sort;
    if (!k) return;
    if (filter.sort === k) filter.asc = !filter.asc; else { filter.sort = k; filter.asc = k !== 'date' && k !== 'amount'; }
    renderTable(scope());
  };
  $('txBody').onchange = (e) => {
    const id = e.target.closest('tr')?.dataset.id;
    const tx = state.transactions.find((t) => t.id === id);
    if (tx && e.target.tagName === 'SELECT') setCategory(tx, e.target.value);
  };
  $('btnMore').onclick = () => { filter.limit += PAGE * 2; renderTable(scope()); };

  // Import dialog
  $('importBody').oninput = (e) => {
    const card = e.target.closest('.filecard[data-i]'), k = e.target.dataset.k;
    if (!card || !k) return;
    const o = pending[+card.dataset.i].opts;
    if (k === 'positiveIsOut') o.positiveIsOut = e.target.value === '1';
    else if (k === 'year') o.year = +e.target.value || o.year;
    else o[k] = e.target.value;
    updateImportSummary();
  };
  $('dlgImport').onclose = () => { if ($('dlgImport').returnValue === 'ok') commitImport(); else pending = []; };

  // Sync + settings
  $('btnSync').onclick = () => runSync(() => syncNow(state, settings), 'Synced with your Google Sheet');
  $('btnSettings').onclick = openSettings;
  $('btnSaveSettings').onclick = () => { readSettingsForm(); $('setStatus').textContent = 'Saved on this device.'; };
  $('btnTest').onclick = async () => {
    readSettingsForm();
    $('setStatus').textContent = 'Testing…';
    try { const r = await api(settings, 'ping'); $('setStatus').textContent = `Connected to “${r.spreadsheet}” (${r.transactions} rows).`; }
    catch (e) { $('setStatus').textContent = e.message; }
  };
  $('btnPull').onclick = () => { readSettingsForm(); if (confirm('Replace everything on this device with the data in the Google Sheet? The Sheet is not changed.')) runSync(() => pullOnly(state, settings), 'This device now mirrors the Sheet'); };
  $('btnExport').onclick = exportCsv;
  $('btnClear').onclick = async () => {
    if (!confirm('Clear the transactions and rules stored in this browser? Your Google Sheet is not touched, and the next Sync brings everything back from it.')) return;
    state = emptyState(); filter.month = filter.category = null; filter.year = 'all';
    await dataChanged(); renderSettingsInfo();
  };
  $('acctManage').onclick = (e) => {
    const name = e.target.dataset.remove;
    if (!name) return;
    // Deliberately awkward: this is the one action that also deletes rows from the Sheet.
    const typed = prompt(`This removes every transaction imported for “${name}”, here and from the Google Sheet on the next sync.\n\nType the account name to confirm:`);
    if (typed === null) return;
    if (typed.trim() !== name) { toast('Name did not match — nothing was removed.'); return; }
    const now = Date.now();
    for (const t of state.transactions) if (t.account === name) state.tombstones[t.id] = now;
    state.transactions = state.transactions.filter((t) => t.account !== name);
    delete state.accounts[name];
    dataChanged(); renderSettingsInfo();
  };

  // Rules
  $('btnRules').onclick = () => { renderRules(); $('dlgRules').showModal(); };
  $('btnAddRule').onclick = () => openRuleDialog({ keyword: '', category: '' });
  $('btnImportRules').onclick = () => $('ruleFile').click();
  $('ruleFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importRules(f); };
  $('btnRefreshNames').onclick = refreshNames;
  $('rulesList').onclick = (e) => { if (e.target.matches('[data-del]')) { deleteRule(e.target.closest('.rule').dataset.id); renderRules(); } };
  $('rulesList').onchange = (e) => {
    const row = e.target.closest('.rule');
    const rule = state.rules.find((r) => r.id === row?.dataset.id);
    if (!rule) return;
    const next = { category: row.querySelector('select').value, merchant: row.querySelector('input').value.trim() };
    if (!next.category && !next.merchant) { toast('A rule needs a merchant name or a category. Use Delete to remove it.'); renderRules(); return; }
    saveRule({ id: rule.id, keyword: rule.keyword, ...next });
  };
  $('ruleKeyword').oninput = $('ruleMerchant').oninput = $('ruleCategory').onchange = updateRuleMatches;
  $('dlgRule').onclose = () => {
    if ($('dlgRule').returnValue !== 'ok' || !ruleDraft) return;
    saveRule({ id: ruleDraft.id, keyword: $('ruleKeyword').value, category: $('ruleCategory').value, merchant: $('ruleMerchant').value });
    if ($('dlgRules').open) renderRules();
  };

  document.querySelectorAll('dialog [data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close('cancel'); });

  // Re-read chart colors when the OS theme flips.
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
  window.addEventListener('online', () => renderSyncState());
  window.addEventListener('offline', () => renderSyncState('', 'Offline'));

  // Install prompt (Chromium); Safari/Firefox use their own "Add to Home Screen".
  let installEvent;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; $('btnInstall').hidden = false; });
  $('btnInstall').onclick = async () => { await installEvent?.prompt(); $('btnInstall').hidden = true; };
}

async function start() {
  wire();
  state = await loadState();
  const ys = years().sort((a, b) => b[1] - a[1]);
  if (ys.length) filter.year = ys[0][0];
  assignColors();
  render();
  if (!navigator.onLine) renderSyncState('', 'Offline');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered', e));
}

// Classic CDN scripts are `defer`, and module scripts run after them, so Chart and Papa exist here.
start();
