#!/usr/bin/env node
// Expense Lens command-line normalizer.
//
// Reads statement CSVs with the same parser and categorizer the app uses and
// prints tab-separated rows in the column order of the "Transactions" tab, so
// you can paste them straight into your Google Sheet. Nothing leaves your
// computer: there are no network calls and no dependencies (Node 18+).
//
//   node tools/normalize.mjs statements/amex-2027-01.csv | xclip -selection clipboard
//   node tools/normalize.mjs --account "Amex Rakuten" --out jan.tsv statements/*.csv
//
// Then in the Sheet: Transactions tab → click the first empty cell in column A
// → paste. Open the app and press Sync; it pulls the new rows in. Pasting the
// same statement twice is harmless: rows have stable ids and are merged.
//
// Options
//   --account NAME     account label for every file given (default: guessed from each file name)
//   --kind credit|bank account type (default: guessed)
//   --sign out|in      what a positive amount means (default: guessed)
//   --year YYYY        year for statements whose dates have none
//   --rules FILE       your custom rules, as a TSV/CSV copy of the Sheet's "Rules" tab
//   --header           print the header row too (for an empty sheet)
//   --out FILE         write to FILE instead of standard output
//   --help

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const COLS = ['id', 'date', 'month', 'merchant', 'description', 'amount', 'account', 'category', 'flowType', 'source', 'locked', 'updatedAt'];
const TEXT = new Set(['id', 'date', 'month', 'merchant', 'description', 'account', 'category', 'flowType', 'source']);

// ---- minimal CSV reader, standing in for the PapaParse call in js/parse.js ----
function parseDelimited(text) {
  const head = text.slice(0, 4000);
  const delim = [',', '\t', ';', '|'].map((d) => [d, head.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => String(v).trim() !== '')); // same as skipEmptyLines: 'greedy'
}
globalThis.Papa = { parse: (text) => ({ data: parseDelimited(text) }) };

// ---- arguments ----
const args = process.argv.slice(2);
const opt = { files: [] };
const need = (flag, i) => { if (args[i + 1] === undefined) fail(`${flag} needs a value`); return args[i + 1]; };
function fail(message) { console.error(`normalize: ${message}\nRun with --help for usage.`); process.exit(2); }
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--help' || a === '-h') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 25).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }
  else if (a === '--header') opt.header = true;
  else if (a === '--account') opt.account = need(a, i++);
  else if (a === '--kind') { opt.kind = need(a, i++); if (!['credit', 'bank'].includes(opt.kind)) fail('--kind must be credit or bank'); }
  else if (a === '--sign') { const v = need(a, i++); if (!['out', 'in'].includes(v)) fail('--sign must be out or in'); opt.positiveIsOut = v === 'out'; }
  else if (a === '--year') { opt.year = Number(need(a, i++)); if (!(opt.year > 1999 && opt.year < 2101)) fail('--year must be a four-digit year'); }
  else if (a === '--rules') opt.rules = need(a, i++);
  else if (a === '--out') opt.out = need(a, i++);
  else if (a.startsWith('--')) fail(`unknown option ${a}`);
  else opt.files.push(a);
}
if (!opt.files.length) fail('give at least one statement file');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (f) => import(pathToFileURL(path.join(root, 'js', f)).href);
const { parseCsvText } = await load('parse.js');
const { buildTransactions, detectPairs } = await load('normalize.js');
const { isCounted } = await load('config.js');

// ---- custom rules (optional) ----
let rules = [];
if (opt.rules) {
  const table = parseDelimited(fs.readFileSync(opt.rules, 'utf8').replace(/^\uFEFF/, ''));
  const header = table[0].map((h) => h.trim().toLowerCase());
  const k = header.indexOf('keyword'), c = header.indexOf('category'), m = header.indexOf('merchant');
  if (k < 0 || (c < 0 && m < 0)) fail(`${opt.rules} needs a "keyword" column and a "category" or "merchant" column (copy the Sheet's Rules tab, header included)`);
  const cell = (r, i) => (i < 0 ? '' : (r[i] || '').trim());
  rules = table.slice(1).filter((r) => cell(r, k) && (cell(r, c) || cell(r, m))).map((r, i) => ({ id: `cli_${i}`, keyword: cell(r, k), category: cell(r, c), merchant: cell(r, m) }));
}

// ---- parse every file ----
const all = [];
const kinds = {};
const money = (n) => n.toLocaleString(undefined, { style: 'currency', currency: 'USD' });
for (const file of opt.files) {
  if (/\.pdf$/i.test(file)) { console.error(`skipped ${file}: PDFs are only supported in the app (use the CSV download instead)`); continue; }
  let parsed;
  try { parsed = parseCsvText(fs.readFileSync(file, 'utf8'), path.basename(file)); }
  catch (e) { console.error(`skipped ${file}: ${e.message}`); continue; }
  const o = { ...parsed.guess };
  if (opt.account) o.account = opt.account;
  if (opt.kind) o.accountKind = opt.kind;
  if (opt.positiveIsOut !== undefined) o.positiveIsOut = opt.positiveIsOut;
  if (opt.year) o.year = opt.year;
  const txs = buildTransactions(parsed, o, rules);
  kinds[o.account] = o.accountKind;
  const seen = new Set(all.map((t) => t.id));
  const fresh = txs.filter((t) => !seen.has(t.id));
  all.push(...fresh);
  const dates = txs.map((t) => t.date).sort();
  const spend = txs.filter(isCounted);
  console.error(`${path.basename(file)}: ${txs.length} rows as "${o.account}" (${o.accountKind === 'bank' ? 'bank' : 'credit card'}, positive = money ${o.positiveIsOut ? 'out' : 'in'}), ${dates[0]} to ${dates[dates.length - 1]}, ${money(spend.reduce((s, t) => s + t.amount, 0))} spending`
    + (fresh.length < txs.length ? `, ${txs.length - fresh.length} repeated from an earlier file skipped` : '')
    + (parsed.needsYear && !opt.year ? ` [dates had no year: assumed ${o.year}, override with --year]` : ''));
  for (const w of parsed.warnings) console.error(`  note: ${w}`);
}
if (!all.length) fail('no transactions were read');

// Card payments and transfers between the files given, so neither side counts as spending.
const paired = detectPairs(all, kinds);
if (paired) console.error(`${paired} rows matched as card payments or transfers between these files`);

// ---- output ----
all.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
const cell = (t, c) => {
  let v = t[c];
  if (c === 'locked') return v ? 'TRUE' : 'FALSE';
  if (c === 'amount') return String(v);
  v = String(v ?? '').replace(/[\t\r\n]+/g, ' ');
  // Statement text is untrusted: never let a pasted cell turn into a formula.
  return TEXT.has(c) && /^[=+\-@]/.test(v) ? `'${v}` : v;
};
const lines = all.map((t) => COLS.map((c) => cell(t, c)).join('\t'));
if (opt.header) lines.unshift(COLS.join('\t'));
const text = lines.join('\n') + '\n';
if (opt.out) { fs.writeFileSync(opt.out, text); console.error(`wrote ${all.length} rows to ${opt.out}`); }
else process.stdout.write(text);
console.error(`${all.length} rows ready to paste into the Transactions tab (column A, first empty row).`);
