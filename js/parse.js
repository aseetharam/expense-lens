// Statement ingestion. Everything runs in the browser: files are read with the
// File API and never leave the device.
//
// parseFile(file) -> ParsedFile
//   rows:  [{ dp:{y,m,d}, desc, amt, dir, type, hint }]
//          amt  = number as printed in the file (sign as the issuer wrote it)
//          dir  = -1 money out, +1 money in, 0 = unknown (decided by sign convention)
//   guess: { account, accountKind, positiveIsOut, year, endMonth }
//
// Turning rows into normalized transactions happens in normalize.js so the
// import preview can re-run it when you change the account name, sign
// convention or statement year.

import { RX_PAYMENT_CARD_SIDE, RX_INCOME, RX_BANK_HINT } from './config.js';

const PDFJS = {
  src: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
  integrity: 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
  worker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
};

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

// ---------------------------------------------------------------- amounts
export function parseAmount(raw) {
  if (raw == null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  let s = String(raw).trim();
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || /^[-−–]/.test(s) || /[-−–]$/.test(s) || /CR$/i.test(s);
  s = s.replace(/(CR|DR)$/i, '').replace(/[()$€£₹\s+−–-]/g, '').replace(/^USD|USD$/i, '');
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56
  else s = s.replace(/,/g, '');
  if (!/^\d*\.?\d+$/.test(s)) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

// ------------------------------------------------------------------ dates
const fixYear = (y) => (y == null ? null : y < 100 ? 2000 + y : y);
function valid(y, m, d) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  if (y != null && !(y >= 1990 && y <= 2100)) return null;
  return { y, m, d };
}

/** Parse a date in any common statement format. `y` is null when the text has no year. */
export function parseDateParts(raw, dayFirst = false) {
  if (raw == null) return null;
  if (raw instanceof Date) return valid(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  // Drop a trailing time, however it is attached: "2026-12-23T07:30", "12/23/2026 07:30", "2026/12/23, 07:30:11".
  const s = String(raw).trim().replace(/[,T\s]+\d{1,2}:\d{2}.*$/, '').trim();
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) return valid(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return valid(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?$/))) {
    const a = +m[1], b = +m[2], y = fixYear(m[3] ? +m[3] : null);
    return dayFirst ? valid(y, b, a) : valid(y, a, b);
  }
  if ((m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:(?:,|\s)\s*(\d{4}))?$/))) {
    const mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
    return mo ? valid(m[3] ? +m[3] : null, mo, +m[2]) : null;
  }
  if ((m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3,9})\.?(?:[-\s,]+(\d{2}|\d{4}))?$/))) {
    const mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
    return mo ? valid(fixYear(m[3] ? +m[3] : null), mo, +m[1]) : null;
  }
  return null;
}

// -------------------------------------------------------------------- CSV
const norm = (h) => String(h ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const COLS = {
  date: ['transaction date', 'trans date', 'date of transaction', 'purchase date', 'date', 'posting date',
    'posted date', 'post date', 'booking date', 'clearing date', 'effective date', 'settlement date'],
  desc: ['description', 'transaction description', 'original description', 'merchant', 'merchant name', 'payee',
    'name', 'memo', 'narrative', 'details', 'transaction', 'particulars', 'reference'],
  amount: ['amount', 'amount usd', 'transaction amount', 'amt', 'value', 'amount in usd', 'billing amount'],
  debit: ['debit', 'debits', 'debit amount', 'withdrawal', 'withdrawals', 'withdrawal amount', 'money out',
    'paid out', 'charges', 'charge'],
  credit: ['credit', 'credits', 'credit amount', 'deposit', 'deposits', 'deposit amount', 'money in',
    'paid in', 'payments'],
  type: ['type', 'transaction type', 'details', 'credit debit indicator', 'cr dr', 'dr cr', 'debit credit', 'indicator'],
  hint: ['category', 'merchant category', 'transaction category'],
};

function pickCol(headers, names, taken) {
  for (const n of names) {
    const i = headers.findIndex((h, idx) => h === n && !taken.has(idx));
    if (i >= 0) return i;
  }
  return -1;
}

function mapHeader(cells) {
  const headers = cells.map(norm);
  const taken = new Set();
  const take = (k) => { const i = pickCol(headers, COLS[k], taken); if (i >= 0) taken.add(i); return i; };
  const map = { date: take('date') };
  if (map.date < 0) {
    map.date = headers.findIndex((h) => /\bdate\b/.test(h));
    if (map.date >= 0) taken.add(map.date);
  }
  map.desc = take('desc');
  map.amount = take('amount');
  if (map.amount < 0) {
    map.amount = headers.findIndex((h, i) => !taken.has(i) && /^amount\b/.test(h));
    if (map.amount >= 0) taken.add(map.amount);
  }
  map.debit = take('debit');
  map.credit = take('credit');
  map.type = take('type');
  map.hint = take('hint');
  map.hasBalance = headers.some((h) => /\bbal(ance)?\b/.test(h));
  const ok = map.date >= 0 && (map.amount >= 0 || map.debit >= 0 || map.credit >= 0);
  return ok ? map : null;
}

/** For exports with no header row (e.g. Wells Fargo): infer columns from content. */
function inferColumns(rows) {
  const sample = rows.slice(0, 40);
  const width = Math.max(...sample.map((r) => r.length));
  const stats = [];
  for (let c = 0; c < width; c++) {
    let dates = 0, nums = 0, decimals = 0, len = 0, filled = 0;
    for (const r of sample) {
      const v = String(r[c] ?? '').trim();
      if (!v) continue;
      filled++;
      len += v.length;
      if (parseDateParts(v)) dates++;
      else if (parseAmount(v) != null) { nums++; if (/\.\d{2}\)?$/.test(v)) decimals++; }
    }
    stats.push({ c, dates, nums, decimals, filled, avgLen: filled ? len / filled : 0 });
  }
  const n = sample.length;
  const date = stats.find((s) => s.dates >= n * 0.8);
  const amount = stats.filter((s) => s !== date && s.nums >= n * 0.8).sort((a, b) => b.decimals - a.decimals)[0];
  const desc = stats.filter((s) => s !== date && s !== amount && s.nums < s.filled * 0.5)
    .sort((a, b) => b.avgLen - a.avgLen)[0];
  if (!date || !amount) return null;
  return { date: date.c, desc: desc ? desc.c : -1, amount: amount.c, debit: -1, credit: -1, type: -1, hint: -1, hasBalance: false };
}

const RX_TYPE_OUT = /debit|sale|purchase|withdraw|charge|fee|\bdr\b|billpay|check_paid/i;
const RX_TYPE_IN = /credit|deposit|payment|return|refund|\bcr\b|dslip/i;

export function parseCsvText(text, fileName = 'statement.csv') {
  const Papa = globalThis.Papa;
  const data = Papa.parse(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' }).data;
  const warnings = [];
  let map = null, start = 0;
  for (let i = 0; i < Math.min(data.length, 40); i++) {
    const m = mapHeader(data[i]);
    if (m) { map = m; start = i + 1; break; }
  }
  if (!map) {
    map = inferColumns(data);
    if (map) warnings.push('No header row found — columns were inferred from the data.');
  }
  if (!map) throw new Error('Could not find date and amount columns in this file.');

  const body = data.slice(start);
  // Day-first (DD/MM) vs month-first (MM/DD): look for a value that settles it.
  let dayFirst = false;
  for (const r of body) {
    const m = String(r[map.date] ?? '').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) { dayFirst = true; break; }
    if (+m[2] > 12) break;
  }

  const rows = [];
  let skipped = 0;
  for (const r of body) {
    const dp = parseDateParts(r[map.date], dayFirst);
    const cell = (i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
    let amt = null, dir = 0;
    if (map.amount >= 0) amt = parseAmount(cell(map.amount));
    if (amt == null && (map.debit >= 0 || map.credit >= 0)) {
      const d = parseAmount(cell(map.debit)), c = parseAmount(cell(map.credit));
      if (d) { amt = Math.abs(d); dir = -1; } else if (c) { amt = Math.abs(c); dir = 1; }
    }
    if (!dp || amt == null || amt === 0) { if (r.some((v) => String(v ?? '').trim())) skipped++; continue; }
    rows.push({ dp, desc: cell(map.desc).replace(/\s+/g, ' ') || '(no description)', amt, dir, type: cell(map.type), hint: cell(map.hint) });
  }
  if (!rows.length) throw new Error('No transactions found in this file.');

  // Unsigned amounts with a Debit/Credit indicator column: take direction per row.
  const undecided = rows.filter((r) => r.dir === 0);
  if (map.type >= 0 && undecided.length && undecided.every((r) => r.amt >= 0)) {
    const outs = undecided.filter((r) => RX_TYPE_OUT.test(r.type)).length;
    const ins = undecided.filter((r) => !RX_TYPE_OUT.test(r.type) && RX_TYPE_IN.test(r.type)).length;
    if (outs && ins && outs + ins >= undecided.length * 0.9) {
      for (const r of undecided) r.dir = RX_TYPE_OUT.test(r.type) ? -1 : RX_TYPE_IN.test(r.type) ? 1 : 0;
    }
  }
  if (skipped) warnings.push(`${skipped} non-transaction line${skipped > 1 ? 's' : ''} skipped.`);
  return finish({ name: fileName, kind: 'csv', rows, warnings, hasBalance: map.hasBalance });
}

// -------------------------------------------------------------------- PDF
let pdfjsReady = null;
function loadPdfJs() {
  if (globalThis.pdfjsLib) return Promise.resolve(globalThis.pdfjsLib);
  pdfjsReady ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PDFJS.src; s.integrity = PDFJS.integrity; s.crossOrigin = 'anonymous';
    s.onload = () => { globalThis.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS.worker; resolve(globalThis.pdfjsLib); };
    s.onerror = () => { pdfjsReady = null; reject(new Error('Could not load the PDF reader (are you offline?).')); };
    document.head.appendChild(s);
  });
  return pdfjsReady;
}

async function extractPdfLines(file) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const items = (await page.getTextContent()).items.filter((i) => i.str && i.str.trim());
    const byY = [];
    for (const it of items) {
      const x = it.transform[4], y = it.transform[5];
      let line = byY.find((l) => Math.abs(l.y - y) < 2.5);
      if (!line) byY.push((line = { y, parts: [] }));
      line.parts.push({ x, w: it.width || 0, s: it.str });
    }
    byY.sort((a, b) => b.y - a.y);
    for (const l of byY) {
      l.parts.sort((a, b) => a.x - b.x);
      let out = '', end = null;
      for (const part of l.parts) {
        if (end != null && part.x - end > 1) out += ' ';
        out += part.s; end = part.x + part.w;
      }
      lines.push(out.replace(/\s+/g, ' ').trim());
    }
  }
  return lines;
}

const D = String.raw`(?:\d{1,2}/\d{1,2}(?:/\d{2,4})?|\d{4}-\d{2}-\d{2}|[A-Z][a-z]{2}[a-z]*\.? \d{1,2}(?:,? \d{4})?)`;
const M = String.raw`(?:-\s?)?\(?\$?\s?\d[\d,]*\.\d{2}\)?(?:\s?(?:CR|DR|-))?`;
const RX_PDF_ROW = new RegExp(`^(${D})\\s+(?:(${D})\\s+)?(.+?)\\s+(${M})(?:\\s+(${M}))?$`);
const RX_SEC_IN = /payments?\b.*\bcredits|deposits|additions|^(?:other )?credits|^payments/i;
const RX_SEC_OUT = /purchases|withdrawals|debits|checks paid|fees|interest charged|charges|subtractions/i;
const RX_FULL_DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b|\b([A-Z][a-z]{2,8})\.? (\d{1,2}), (\d{4})\b/g;

/** Turn text lines from a statement PDF into rows. Exported for testing. */
export function parsePdfLines(lines, fileName = 'statement.pdf') {
  const rows = [];
  const years = {};
  let section = 0, latest = null;
  for (const line of lines) {
    for (const y of line.match(/\b20\d{2}\b/g) || []) years[y] = (years[y] || 0) + 1;
    for (const m of line.matchAll(RX_FULL_DATE)) {
      const dp = m[1] ? valid(fixYear(+m[3]), +m[1], +m[2]) : valid(+m[6], MONTHS[m[4].slice(0, 3).toLowerCase()], +m[5]);
      if (dp && dp.y && (!latest || dp.y * 512 + dp.m * 32 + dp.d > latest.y * 512 + latest.m * 32 + latest.d)) latest = dp;
    }
    const m = line.match(RX_PDF_ROW);
    if (!m) {
      if (line.length < 70 && !/\d\.\d{2}\b/.test(line)) {
        if (RX_SEC_IN.test(line)) section = 1;
        else if (RX_SEC_OUT.test(line)) section = -1;
      }
      continue;
    }
    const dp = parseDateParts(m[1]);
    const amt = parseAmount(m[4]);
    if (!dp || amt == null || amt === 0) continue;
    const desc = m[3].replace(/\s+/g, ' ').trim();
    if (/^(?:total|subtotal|balance|beginning|ending|previous|new balance)\b/i.test(desc)) continue;
    let dir = 0, val = amt;
    if (section === 1) { dir = 1; val = Math.abs(amt); }
    else if (section === -1) { dir = amt < 0 ? 1 : -1; val = Math.abs(amt); }
    rows.push({ dp, desc, amt: val, dir, type: '', hint: '' });
  }
  if (!rows.length) {
    throw new Error('No transaction lines recognised in this PDF. If it is a scanned image, or the layout is unusual, download the CSV export from your issuer instead.');
  }
  const modeYear = +(Object.entries(years).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0) || null;
  const year = modeYear ?? latest?.y ?? new Date().getFullYear();
  const endMonth = latest && latest.y === year ? latest.m : 12;
  const warnings = ['PDF parsing is best-effort — check the preview and totals. CSV exports are more reliable.'];
  return finish({ name: fileName, kind: 'pdf', rows, warnings, hasBalance: false, year, endMonth });
}

// ----------------------------------------------------------------- guesses
export function guessAccountName(fileName) {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\b\d{6,}\b/g, ' ')
    .replace(/(\D)\d{8,}/g, '$1 ')
    .replace(/\b(?:activity|statements?|transactions?|export|download|history|csv|pdf|ytd|year ?end|summary|sample|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|q[1-4]|20\d{2}|\d{1,2})\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  return base ? base.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : 'Account';
}

function finish(parsed) {
  const { rows } = parsed;
  // Sign convention for rows whose direction is not explicit.
  let pos = 0, neg = 0; // votes for "a positive number means money out"
  const open = rows.filter((r) => r.dir === 0);
  for (const r of open) {
    if (RX_TYPE_OUT.test(r.type)) r.amt > 0 ? pos++ : neg++;
    else if (RX_TYPE_IN.test(r.type)) r.amt > 0 ? neg++ : pos++;
  }
  if (pos + neg === 0) {
    for (const r of open) if (RX_PAYMENT_CARD_SIDE.test(r.desc) || RX_INCOME.test(r.desc)) r.amt > 0 ? neg++ : pos++;
  }
  if (pos + neg === 0) for (const r of open) r.amt > 0 ? pos++ : neg++; // purchases outnumber credits
  const bankish = rows.filter((r) => RX_BANK_HINT.test(r.desc) || /ACH_|DEBIT_CARD|DSLIP|CHECK_/i.test(r.type)).length;
  parsed.needsYear = rows.some((r) => r.dp.y == null);
  parsed.needsSign = open.length > 0;
  parsed.guess = {
    account: guessAccountName(parsed.name),
    accountKind: parsed.hasBalance || /checking|savings|debit|bank/i.test(parsed.name) || bankish >= Math.max(2, rows.length * 0.02) ? 'bank' : 'credit',
    positiveIsOut: pos >= neg,
    year: parsed.year ?? new Date().getFullYear(),
    endMonth: parsed.endMonth ?? 12,
  };
  return parsed;
}

// -------------------------------------------------------------- entry point
export async function parseFile(file) {
  const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  if (isPdf) return parsePdfLines(await extractPdfLines(file), file.name);
  if (/\.(xlsx?|ofx|qfx|qif)$/i.test(file.name)) throw new Error('Unsupported format — export as CSV or PDF.');
  return parseCsvText(await file.text(), file.name);
}
