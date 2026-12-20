// Reads public Zcash mainnet block data (height and block hash) from a block explorer.
// Read-only: no keys, no wallet, no transactions. Hashes are cached in localStorage.
// If the explorer is unreachable, the player can paste a block hash by hand from
// any explorer or from their own node: `zcash-cli getblockhash <height>`.
const API = 'https://api.blockchair.com/zcash';
const cacheKey = h => `sr-blockhash-${h}`;
const store = typeof localStorage !== 'undefined' ? localStorage : null;

async function getJSON(url) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(tm); }
}

export async function fetchTip() {
  const j = await getJSON(`${API}/stats`);
  const d = j && j.data;
  if (!d || !Number.isInteger(d.best_block_height)) throw new Error('unexpected explorer answer');
  if (d.best_block_hash && store) store.setItem(cacheKey(d.best_block_height), d.best_block_hash);
  return { height: d.best_block_height, hash: d.best_block_hash };
}

export async function fetchBlockHash(height) {
  const c = store && store.getItem(cacheKey(height));
  if (c) return c;
  const j = await getJSON(`${API}/dashboards/block/${height}`);
  const b = j && j.data && j.data[String(height)] && j.data[String(height)].block;
  const hash = b && b.hash;
  if (!/^[0-9a-f]{64}$/.test(hash || '')) throw new Error('no hash for block ' + height);
  if (store) store.setItem(cacheKey(height), hash);
  return hash;
}

export function rememberHash(height, hash) { if (store) store.setItem(cacheKey(height), hash.toLowerCase()); }
