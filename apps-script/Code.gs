/**
 * Expense Lens — Google Sheets backend (Apps Script Web App)
 * ---------------------------------------------------------------------------
 * Stores your normalized transactions and category rules in YOUR Google Sheet.
 * The app talks to it with a secret token that you choose.
 *
 * SETUP (about 3 minutes — full walkthrough in the README)
 *   1. Create a Google Sheet. Extensions → Apps Script. Replace the editor
 *      contents with this file.
 *   2. Set your token: either edit TOKEN below, or (better) Project Settings →
 *      Script properties → add  API_TOKEN = <a long random string>.
 *      Use at least 20 characters; run generateToken() to get a good one.
 *   3. Deploy → New deployment → type "Web app"
 *        Execute as:      Me
 *        Who has access:  Anyone
 *      Authorize when asked, then copy the Web App URL (ends in /exec).
 *   4. In Expense Lens → Settings, paste the URL and the token, press
 *      "Test connection", then "Sync".
 *
 * "Anyone" access is required so the browser can reach the script without a
 * Google login redirect; every request is still rejected unless it carries
 * your token. Treat the token like a password. After editing this file,
 * publish it with Deploy → Manage deployments → Edit → Version: New version.
 */

// Fallback token if no API_TOKEN script property is set. Leave as-is to force
// the script-property route.
const TOKEN = 'CHANGE_ME';

// Leave empty when the script is bound to the Sheet (created via Extensions →
// Apps Script). For a standalone script, paste the spreadsheet ID here.
const SPREADSHEET_ID = '';

const SHEETS = {
  transactions: {
    name: 'Transactions',
    cols: ['id', 'date', 'month', 'merchant', 'description', 'amount', 'account', 'category', 'flowType', 'source', 'locked', 'updatedAt'],
    text: ['id', 'date', 'month', 'merchant', 'description', 'account', 'category', 'flowType', 'source'],
  },
  rules: { name: 'Rules', cols: ['id', 'keyword', 'category', 'merchant', 'updatedAt'], text: ['id', 'keyword', 'category', 'merchant'] },
  deleted: { name: 'Deleted', cols: ['id', 'deletedAt'], text: ['id'] },
  meta: { name: 'Meta', cols: ['key', 'value'], text: ['key', 'value'] },
};

// ------------------------------------------------------------------ entry
function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request.' }); }

  const expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN') || TOKEN;
  if (!expected || expected === 'CHANGE_ME' || expected.length < 16) {
    return json_({ ok: false, error: 'Set a token of at least 16 characters in the script (API_TOKEN script property) and redeploy.' });
  }
  if (!safeEqual_(String(req.token || ''), expected)) {
    Utilities.sleep(800); // slow down guessing
    return json_({ ok: false, error: 'Wrong token.' });
  }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const ss = SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
    switch (req.action) {
      case 'ping':
        return json_({ ok: true, spreadsheet: ss.getName(), transactions: Math.max(0, sheet_(ss, SHEETS.transactions).getLastRow() - 1) });
      case 'pull':
        return json_(Object.assign({ ok: true }, pull_(ss)));
      case 'push':
        return json_(Object.assign({ ok: true }, push_(ss, req)));
      default:
        return json_({ ok: false, error: 'Unknown action.' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (err) { /* not held */ }
  }
}

// Opening the URL in a browser shows that the deployment is alive (no data).
function doGet() {
  return json_({ ok: true, service: 'Expense Lens', hint: 'POST with your token to use this endpoint.' });
}

// ------------------------------------------------------------------- pull
function pull_(ss) {
  const tombstones = {};
  read_(ss, SHEETS.deleted).forEach(function (r) { if (r.id) tombstones[r.id] = Number(r.deletedAt) || 0; });
  let accounts = {}, profiles = {};
  read_(ss, SHEETS.meta).forEach(function (r) {
    if (r.key === 'accounts') { try { accounts = JSON.parse(r.value); } catch (err) { /* ignore */ } }
    if (r.key === 'profiles') { try { profiles = JSON.parse(r.value); } catch (err) { /* ignore */ } }
  });
  return {
    profiles: profiles,
    transactions: read_(ss, SHEETS.transactions).filter(function (t) { return t.id && t.date; }).map(function (t) {
      t.amount = Number(t.amount) || 0;
      t.locked = t.locked === true || String(t.locked).toUpperCase() === 'TRUE';
      t.updatedAt = Number(t.updatedAt) || 0;
      t.month = String(t.date).slice(0, 7);
      return t;
    }),
    rules: read_(ss, SHEETS.rules).filter(function (r) { return r.id && r.keyword; }).map(function (r) {
      r.updatedAt = Number(r.updatedAt) || 0;
      return r;
    }),
    tombstones: tombstones,
    accounts: accounts,
  };
}

// ------------------------------------------------------------------- push
// A push MERGES into the Sheet; it never replaces it. Rows already in the Sheet
// stay unless the request names them in `tombstones` (an explicit delete made
// in the app). So an empty or out-of-date browser cannot wipe your data, and
// rows you paste in by hand survive the next sync.
function push_(ss, req) {
  const current = pull_(ss);
  const tombstones = current.tombstones;
  Object.keys(req.tombstones || {}).forEach(function (id) {
    tombstones[id] = Math.max(Number(req.tombstones[id]) || 0, tombstones[id] || 0);
  });
  const txs = mergeById_(current.transactions, req.transactions || [], tombstones)
    .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  const rules = mergeById_(current.rules, req.rules || [], tombstones);
  write_(ss, SHEETS.transactions, txs);
  write_(ss, SHEETS.rules, rules);
  write_(ss, SHEETS.deleted, Object.keys(tombstones).map(function (id) { return { id: id, deletedAt: tombstones[id] }; }));
  write_(ss, SHEETS.meta, [
    { key: 'accounts', value: JSON.stringify(Object.assign({}, current.accounts, req.accounts || {})) },
    { key: 'profiles', value: JSON.stringify(Object.assign({}, current.profiles, req.profiles || {})) },
    { key: 'lastPush', value: new Date().toISOString() },
    { key: 'schema', value: '2' },
  ]);
  return { transactions: txs.length, rules: rules.length };
}

// Union by id: the incoming record wins unless the Sheet's copy is newer.
// Records deleted in the app (tombstone at least as new as the record) drop out.
function mergeById_(existing, incoming, tombstones) {
  const map = {}, order = [];
  existing.concat(incoming).forEach(function (r, i) {
    if (!r || !r.id) return;
    const cur = map[r.id];
    if (!cur) { map[r.id] = r; order.push(r.id); return; }
    const fromRequest = i >= existing.length;
    if (fromRequest ? (Number(r.updatedAt) || 0) >= (Number(cur.updatedAt) || 0) : (Number(r.updatedAt) || 0) > (Number(cur.updatedAt) || 0)) map[r.id] = r;
  });
  return order.map(function (id) { return map[id]; }).filter(function (r) {
    return !(tombstones[r.id] >= (Number(r.updatedAt) || 0));
  });
}

// ---------------------------------------------------------------- helpers
function sheet_(ss, def) {
  return ss.getSheetByName(def.name) || ss.insertSheet(def.name);
}

function read_(ss, def) {
  const sh = sheet_(ss, def);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const tz = ss.getSpreadsheetTimeZone();
  // Read by header name so you can reorder or add columns in the Sheet.
  const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  return sh.getRange(2, 1, last - 1, header.length).getValues().map(function (row) {
    const o = {};
    def.cols.forEach(function (c) {
      const i = header.indexOf(c);
      let v = i < 0 ? '' : row[i];
      if (v instanceof Date) v = Utilities.formatDate(v, tz, 'yyyy-MM-dd'); // a date cell someone reformatted
      if (typeof v === 'string' && /^'[=+\-@]/.test(v)) v = v.slice(1);     // undo safeText_ if the quote was kept
      o[c] = v;
    });
    return o;
  });
}

function write_(ss, def, records) {
  const sh = sheet_(ss, def);
  const width = def.cols.length;
  const rows = records.map(function (r) {
    return def.cols.map(function (c) {
      const v = r[c];
      if (v === undefined || v === null) return '';
      return def.text.indexOf(c) >= 0 ? safeText_(v) : v;
    });
  });
  sh.clearContents();
  // Plain-text format first, so "2025-03" stays a string and nothing is parsed as a formula.
  def.text.forEach(function (c) {
    sh.getRange(1, def.cols.indexOf(c) + 1, Math.max(rows.length + 1, 2), 1).setNumberFormat('@');
  });
  sh.getRange(1, 1, 1, width).setValues([def.cols]).setFontWeight('bold');
  if (rows.length) sh.getRange(2, 1, rows.length, width).setValues(rows);
  if (sh.getFrozenRows() !== 1) sh.setFrozenRows(1);
}

// Statement descriptions are untrusted text: never let one become a formula.
function safeText_(v) {
  const s = String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ------------------------------------------------- run these from the editor
/** Creates a strong random token, stores it as the API_TOKEN script property and logs it once. */
function generateToken() {
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('API_TOKEN', token);
  Logger.log('Your token (copy it into Expense Lens → Settings): ' + token);
}

/** Creates the tabs up front (optional — the first push does it anyway). */
function setupSheets() {
  const ss = SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (k) { write_(ss, SHEETS[k], []); });
}
