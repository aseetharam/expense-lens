// Normalization: raw statement rows -> the unified transaction schema.
//
//   id           stable hash of account + date + amount + description (+ occurrence)
//   date         YYYY-MM-DD (transaction date)
//   month        YYYY-MM
//   merchant     cleaned-up merchant name
//   description  raw description as printed on the statement
//   amount       number; POSITIVE = money out (spend), NEGATIVE = money in
//   account      account / card label you chose at import
//   category     spending category, or Card Payment / Transfer / Income
//   flowType     expense | refund | income | payment | transfer
//   source       file the row came from
//   locked       true once you set the category by hand (rules never override it)
//   updatedAt    ms timestamp, used to merge with the Google Sheet

import {
  CATEGORIES, BUILTIN_RULES, ISSUER_CATEGORY_MAP, RX_PAYMENT_CARD_SIDE, RX_PAYMENT_BANK_SIDE,
  RX_TRANSFER, RX_REFUND, RX_INCOME, RX_MOVEMENT_HINT, RX_CASHBACK, RX_DIVIDEND, RX_REIMBURSE, RX_INVEST, MERCHANT_ALIASES,
} from './config.js';

// Targets that take a row out of spending, and the flow type each one sets.
// `Reimbursable` is used for BOTH sides of a work expense: the purchase you
// paid for and the repayment from your employer, so the pair nets to zero.
export const NON_SPEND = {
  Income: 'income', 'Dividends & Interest': 'income', 'Cashback & Rewards': 'income', 'Other Income': 'income',
  Reimbursable: 'reimbursable', Investments: 'investment', 'Card Payment': 'payment', Transfer: 'transfer',
};
export const FLOW_CATEGORY = { payment: 'Card Payment', transfer: 'Transfer', income: 'Income', reimbursable: 'Reimbursable', investment: 'Investments' };
export const TARGETS = [...CATEGORIES, ...Object.keys(NON_SPEND)];

const pad = (n) => String(n).padStart(2, '0');
const cents = (n) => Math.round(Math.abs(n) * 100);
const normDesc = (s) => String(s).toUpperCase().replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function hash(str) { // cyrb53
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// --------------------------------------------------------------- merchant
export function cleanMerchant(desc) {
  let s = ' ' + normDesc(desc).replace(/&AMP;/g, '&') + ' ';
  s = s
    .replace(/\bREF:\s?\S+\s+AUTH:.*$/g, ' ')                       // "Ref:000123 Auth:456 PurchDate:..." tails
    .replace(/\bNULL\b|\bX{3,}[\d-]*\b/g, ' ')                       // "null XXXXXXXXXXXX1234" card masks
    .replace(/^\s*(?:ACH (?:DEPOSIT|WITHDRAWAL)|PREAUTHORIZED (?:DEPOSIT|WITHDRAWAL)|GGLPAY|APLPAY)\b/g, ' ')
    .replace(/\b(?:PURCHASE AUTHORIZED ON|RECURRING PAYMENT AUTHORIZED ON|CHECKCARD|CHECK CARD|DEBIT CARD PURCHASE|POS DEBIT|POS PURCHASE|DEBIT PURCHASE|CARD PURCHASE|RECURRING|REFUND FROM|VISA DDA PUR|ACH DEBIT|ACH CREDIT|PPD ID:?|WEB ID:?|ORIG CO NAME:?)\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
    .replace(/^\s*(?:PAYPAL|CTLP|[A-Z0-9]{2,3})\s?\*\s?(?=\S)/g, ' ') // processor prefixes: SQ *, TST*, PAYPAL *, MED*
    .replace(/^\s*SP\s(?=\S+\s)/g, ' ')
    .replace(/(?<=\S)\s\S+\.COM\/BILL\b|\s(?:HELP|WWW)\.\S+/g, ' ')
    .replace(/\.COM(?:\/BILL)?\b/g, ' ')
    .replace(/\*(?=[A-Z0-9]*\d)[A-Z0-9]{6,}\b/g, ' ') // order ids after an asterisk, not merchant names
    .replace(/#\s?\d+/g, ' ')
    .replace(/\b[A-Z]*\d{5,}[A-Z0-9]*\b/g, ' ')
    .replace(/\b\d{3}-\d{3}-\d{4}\b|\b\d{3}-\d{4}\b/g, ' ')
    .replace(/\s+(?:[A-Z]{2})\s*$/g, ' ') // trailing state code
    .replace(/[*]+/g, ' ')
    .replace(/\b(?:ID|STORE)\b|\b\d{3,}\b/g, ' ')
    .replace(/\s[:.\-]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (!s) s = normDesc(desc);
  // Title-case for display.
  return s.toLowerCase().replace(/(^|[\s\-/&.])([a-z])/g, (_, a, b) => a + b.toUpperCase()).slice(0, 48);
}

/** Display name for a description: your rule's name, else a well-known merchant, else the cleaned-up text. */
export function merchantName(desc, rules = []) {
  const rule = matchRule(desc, rules, 'merchant');
  if (rule) return String(rule.merchant).trim().slice(0, 48);
  const d = normDesc(desc);
  for (const [rx, name] of MERCHANT_ALIASES) if (rx.test(d)) return name;
  return cleanMerchant(desc);
}

// ---------------------------------------------------------- categorization
const BUILTIN = Object.entries(BUILTIN_RULES).map(([category, words]) => {
  const alts = [...new Set(words.map((w) => w.trim()))].sort((a, b) => b.length - a.length).map(esc);
  return { category, rx: new RegExp(`(?<![A-Z])(?:${alts.join('|')})(?![A-Z])`) };
});

export function builtinCategory(desc, hint) {
  const d = normDesc(desc);
  let best = null, len = 0;
  for (const { category, rx } of BUILTIN) {
    const m = rx.exec(d);
    if (m && m[0].length > len) { best = category; len = m[0].length; }
  }
  if (best) return best;
  if (hint) for (const [rx, category] of ISSUER_CATEGORY_MAP) if (rx.test(hint)) return category;
  return 'Other';
}

/**
 * Longest matching custom rule that sets `field`, or null.
 * Rules are { id, keyword, category?, merchant? }: a rule may set a category, a merchant name, or both.
 */
export function matchRule(desc, rules, field = 'category') {
  const d = normDesc(desc);
  let best = null;
  for (const r of rules) {
    if (!r[field]) continue;
    const k = normDesc(r.keyword);
    if (k && d.includes(k) && (!best || k.length > normDesc(best.keyword).length)) best = r;
  }
  return best;
}

/** Point a transaction at a category (or Card Payment / Transfer / Income). */
export function applyTarget(tx, target) {
  if (NON_SPEND[target]) { tx.flowType = NON_SPEND[target]; tx.category = target; } else {
    tx.flowType = tx.amount < 0 ? 'refund' : 'expense';
    tx.category = CATEGORIES.includes(target) ? target : 'Other';
  }
  return tx;
}

/** Automatic classification of one transaction (custom rules first, then built-ins). */
export function classify(tx, rules, accountKind = 'credit', hint = '') {
  const rule = matchRule(tx.description, rules);
  if (rule) return applyTarget(tx, rule.category);
  const d = tx.description, out = tx.amount > 0;
  if (!out && accountKind === 'credit' && RX_PAYMENT_CARD_SIDE.test(d)) return applyTarget(tx, 'Card Payment');
  if (out && RX_PAYMENT_BANK_SIDE.test(d)) return applyTarget(tx, 'Card Payment');
  if (!out && RX_DIVIDEND.test(d)) return applyTarget(tx, 'Dividends & Interest'); // before Transfer: brokers pay dividends
  if (RX_INVEST.test(d)) return applyTarget(tx, 'Investments');
  if (RX_TRANSFER.test(d)) return applyTarget(tx, 'Transfer');
  const cat = builtinCategory(d, hint);
  if (out) return applyTarget(tx, cat);
  if (RX_REIMBURSE.test(d)) return applyTarget(tx, 'Reimbursable');
  if (RX_CASHBACK.test(d)) return applyTarget(tx, 'Cashback & Rewards');
  if (RX_INCOME.test(d) && !RX_REFUND.test(d) && cat === 'Other') return applyTarget(tx, 'Income');
  if (accountKind === 'credit') return applyTarget(tx, cat);
  if (RX_REFUND.test(d) || (cat !== 'Other' && !RX_INCOME.test(d))) return applyTarget(tx, cat);
  return applyTarget(tx, 'Income');
}

// ------------------------------------------------------------ build + ids
/**
 * Turn a ParsedFile into normalized transactions.
 * opts: { account, accountKind: 'credit'|'bank', positiveIsOut, year, endMonth }
 */
export function buildTransactions(parsed, opts, rules = []) {
  const seen = new Map();
  const now = Date.now();
  const out = [];
  for (const r of parsed.rows) {
    let y = r.dp.y;
    if (y == null) y = r.dp.m > (opts.endMonth ?? 12) ? opts.year - 1 : opts.year;
    const date = `${y}-${pad(r.dp.m)}-${pad(r.dp.d)}`;
    let amount;
    if (r.dir === -1) amount = Math.abs(r.amt);
    else if (r.dir === 1) amount = -Math.abs(r.amt);
    else amount = opts.positiveIsOut ? r.amt : -r.amt;
    amount = Math.round(amount * 100) / 100;
    const key = `${opts.account}|${date}|${amount < 0 ? '-' : ''}${cents(amount)}|${normDesc(r.desc)}`;
    const n = (seen.get(key) || 0) + 1; // identical rows inside one file are real, keep each
    seen.set(key, n);
    const tx = {
      id: `t_${hash(key)}_${n}`, date, month: date.slice(0, 7), merchant: merchantName(r.desc, rules), description: r.desc,
      amount, account: opts.account, category: 'Other', flowType: 'expense', source: parsed.name, locked: false, updatedAt: now,
    };
    classify(tx, rules, opts.accountKind, r.hint);
    out.push(tx);
  }
  return out;
}

/**
 * Monthly statements for one account rarely share rows, so duplicates cannot
 * tell us which account a new file belongs to. Match on the name instead: the
 * known account whose words all appear in the name guessed from the file
 * (longest such account wins). Returns the known label or null.
 */
export function matchKnownAccount(guess, known) {
  const words = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const have = new Set(words(guess));
  let best = null, size = 0;
  for (const name of known) {
    const w = words(name);
    if (w.length && w.every((x) => have.has(x)) && w.length > size) { best = name; size = w.length; }
  }
  return best;
}

/** Split incoming rows into new ones and ones already stored (same id). */
export function dedupe(existing, incoming) {
  const ids = new Set(existing.map((t) => t.id));
  const fresh = [], dupes = [];
  for (const t of incoming) (ids.has(t.id) ? dupes : fresh).push(t);
  return { fresh, dupes };
}

/** If these rows mostly already exist under another account label, name it. */
export function suggestAccount(existing, incoming) {
  const k = (t) => `${t.date}|${t.amount}|${normDesc(t.description)}`;
  const byKey = new Map(existing.map((t) => [k(t), t.account]));
  const counts = {};
  for (const t of incoming) { const a = byKey.get(k(t)); if (a) counts[a] = (counts[a] || 0) + 1; }
  const [name, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || [];
  return n >= Math.max(3, incoming.length * 0.3) ? name : null;
}

// ----------------------------------------------- transfer / payment pairing
const day = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
const isMovement = (t) => t.flowType === 'payment' || t.flowType === 'transfer' || t.flowType === 'investment';

/**
 * Find equal-and-opposite rows on two different accounts within a few days of
 * each other (a card payment leaving checking and arriving on the card, or a
 * transfer between accounts) and flag both sides so neither counts as spending.
 * Returns the number of transactions changed.
 */
export function detectPairs(txs, accountKinds = {}, windowDays = 4) {
  const inflows = new Map();
  for (const t of txs) {
    if (t.amount < 0) {
      const c = cents(t.amount);
      if (!inflows.has(c)) inflows.set(c, []);
      inflows.get(c).push(t);
    }
  }
  const used = new Set();
  const now = Date.now();
  let changed = 0;
  const convertible = (t, partner) => !t.locked && !isMovement(t) && (t.category === 'Other' || t.category === 'Income')
    && (RX_MOVEMENT_HINT.test(t.description) || isMovement(partner) || RX_MOVEMENT_HINT.test(partner.description));
  const outs = txs.filter((t) => t.amount > 0).sort((a, b) => a.date.localeCompare(b.date));
  for (const o of outs) {
    const cands = (inflows.get(cents(o.amount)) || [])
      .filter((i) => !used.has(i.id) && i.account !== o.account && Math.abs(day(i.date) - day(o.date)) <= windowDays)
      .sort((a, b) => Math.abs(day(a.date) - day(o.date)) - Math.abs(day(b.date) - day(o.date)));
    for (const i of cands) {
      const co = convertible(o, i), ci = convertible(i, o);
      if (!co && !ci && !(isMovement(o) && isMovement(i))) continue;
      used.add(i.id);
      const kind = o.flowType === 'investment' || i.flowType === 'investment' ? 'Investments' : o.flowType === 'payment' || i.flowType === 'payment'
        || accountKinds[o.account] === 'credit' || accountKinds[i.account] === 'credit'
        || RX_PAYMENT_CARD_SIDE.test(i.description) ? 'Card Payment' : 'Transfer';
      for (const [t, ok] of [[o, co], [i, ci]]) {
        if (ok) { applyTarget(t, kind); t.updatedAt = now; changed++; }
      }
      break;
    }
  }
  return changed;
}
