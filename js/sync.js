// Google Sheets persistence through your own Apps Script Web App.
//
// The request is a "simple" CORS POST (text/plain body, no custom headers), so
// the browser does not send a preflight that Apps Script cannot answer. The
// token travels in the POST body, never in the URL.

export async function api(settings, action, payload = {}) {
  if (!settings.url || !settings.token) throw new Error('Add your Web App URL and token in Settings first.');
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(settings.url)) {
    throw new Error('The Web App URL should look like https://script.google.com/macros/s/…/exec');
  }
  let res;
  try {
    res = await fetch(settings.url, {
      method: 'POST', redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: settings.token, action, ...payload }),
    });
  } catch {
    throw new Error(navigator.onLine ? 'Could not reach the Web App. Check the URL, and that it is deployed with access “Anyone”.' : 'You are offline.');
  }
  let data;
  try { data = JSON.parse(await res.text()); }
  catch { throw new Error('The Web App did not return JSON. Re-deploy it (Deploy → Manage deployments → New version) with access “Anyone”.'); }
  if (!data.ok) throw new Error(data.error || 'The Web App reported an error.');
  return data;
}

/** Union two record lists by id. Newest updatedAt wins; on a tie the Sheet wins, so hand edits there flow back. */
function mergeById(local, remote, tombstones) {
  const map = new Map(local.map((r) => [r.id, r]));
  for (const r of remote) {
    const mine = map.get(r.id);
    if (!mine || (r.updatedAt || 0) >= (mine.updatedAt || 0)) {
      // A Sheet backend from before merchant names has no such column: keep this device's name for the same version of a rule.
      const keep = mine && mine.merchant && !r.merchant && (r.updatedAt || 0) === (mine.updatedAt || 0);
      map.set(r.id, keep ? { ...r, merchant: mine.merchant } : r);
    }
  }
  return [...map.values()].filter((r) => !(tombstones[r.id] >= (r.updatedAt || 0)));
}

export function mergeStates(local, remote) {
  const tombstones = { ...(remote.tombstones || {}) };
  for (const [id, ts] of Object.entries(local.tombstones || {})) tombstones[id] = Math.max(ts, tombstones[id] || 0);
  return {
    ...local,
    tombstones,
    transactions: mergeById(local.transactions, remote.transactions || [], tombstones),
    rules: mergeById(local.rules, remote.rules || [], tombstones),
    accounts: { ...(remote.accounts || {}), ...local.accounts },
    profiles: { ...(remote.profiles || {}), ...(local.profiles || {}) },
  };
}

const payload = (s) => ({ transactions: s.transactions, rules: s.rules, tombstones: s.tombstones, accounts: s.accounts, profiles: s.profiles || {} });

/** Two-way sync: pull the Sheet, merge with local data, push the merged result back. */
export async function syncNow(state, settings) {
  const remote = await api(settings, 'pull');
  const merged = mergeStates(state, remote);
  await api(settings, 'push', payload(merged));
  merged.lastSync = Date.now();
  return { state: merged, pulled: merged.transactions.length - state.transactions.length };
}
// There is deliberately no "push only": sending this device's data without
// merging first is how a Sheet gets wiped by an empty or stale browser.
export async function pullOnly(state, settings) {
  const r = await api(settings, 'pull');
  return { ...state, transactions: r.transactions || [], rules: r.rules || [], tombstones: r.tombstones || {}, accounts: { ...state.accounts, ...(r.accounts || {}) }, profiles: { ...(state.profiles || {}), ...(r.profiles || {}) }, lastSync: Date.now() };
}
