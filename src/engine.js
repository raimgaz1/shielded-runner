// Shielded Runner — deterministic game engine.
// No DOM, no floats in game logic, no Math.random: the same seed + the same
// input log always gives the same score, in any browser and in Node.
// That is what lets the organizer verify a score by replaying it.
import { sha256 } from './zcash.js';

export const VERSION = 'SR1';
export const TPS = 60;                 // ticks per second
export const RUN_TICKS = 75 * TPS;     // 75 s = Zcash target block time
export const INPUT_STEP = 4;           // inputs are applied every 4 ticks (15 Hz)
export const LANES = 3;
export const FX = 16;                  // fixed point: 1 px = 16 units
export const PLAYER_X = 200 * FX;
export const SPAWN_X = 1040 * FX;
const HIT_R = 26 * FX;                 // horizontal collision radius
export const SHIELD_TICKS = 5 * TPS;
const INVULN_TICKS = 60;
export const START_LIVES = 3;

export const T = { COIN: 1, TRACKER: 2, SHIELD: 3, MEMO: 4 };

const enc = new TextEncoder();
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

/** Seed for a round: SHA-256("ShieldRunner/v1/<height>/<blockhash>"). */
export function roundSeed(height, blockHash) {
  const h = String(blockHash || '').toLowerCase().trim();
  if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('block hash must be 64 hex chars');
  return sha256(enc.encode(`ShieldRunner/v1/${height}/${h}`));
}
export const seedHex = s => hex(s);

/** sfc32 PRNG seeded from 16 bytes of the round seed. Integer only. */
export function prng(seed) {
  const dv = new DataView(seed.buffer, seed.byteOffset, seed.byteLength);
  let a = dv.getUint32(0), b = dv.getUint32(4), c = dv.getUint32(8), d = dv.getUint32(12);
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11); d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 12; i++) next();
  return { next, int: n => next() % n };
}

/** Speed in fixed units per tick: 5 px/tick at start, 9 px/tick at the end. */
export const speedAt = tick => 80 + Math.floor(tick * 64 / RUN_TICKS);

export function newGame(seed) {
  return {
    seed, rng: prng(seed), tick: 0, lane: 1, lives: START_LIVES, score: 0,
    coins: 0, dodged: 0, shieldsUsed: 0, distance: 0, nextSpawn: 0,
    shield: 0, invuln: 0, objects: [], events: [], over: false, finished: false, nextId: 1,
  };
}

// Track generation: patterns are drawn from the PRNG as distance passes,
// so the whole track is fixed by the block hash, not by how you play.
function spawnPattern(g) {
  const r = g.rng, x0 = SPAWN_X;
  const roll = r.int(100);
  const add = (type, lane, dx = 0) => g.objects.push({ id: g.nextId++, type, lane, x: x0 + dx * FX, hit: false });
  const progress = g.tick / RUN_TICKS;
  let gap;
  if (roll < 34) {                                  // coin line in one lane
    const lane = r.int(3), n = 3 + r.int(4);
    for (let i = 0; i < n; i++) add(T.COIN, lane, i * 56);
    gap = n * 56 + 120;
  } else if (roll < 62) {                           // one tracker + coins in another lane
    const lane = r.int(3); add(T.TRACKER, lane);
    const cl = (lane + 1 + r.int(2)) % 3;
    for (let i = 0; i < 3; i++) add(T.COIN, cl, i * 56);
    gap = 300;
  } else if (roll < 80 + Math.floor(progress * 10)) { // two trackers, one lane free (never all three)
    const free = r.int(3);
    for (let l = 0; l < 3; l++) if (l !== free) add(T.TRACKER, l, r.int(2) * 70);
    add(T.COIN, free, 30);
    gap = 340;
  } else if (roll < 93) {                           // shield orb, then a tracker wall behind it
    const lane = r.int(3); add(T.SHIELD, lane);
    for (let l = 0; l < 3; l++) add(T.TRACKER, l, 420 + l * 40);
    for (let i = 0; i < 4; i++) add(T.COIN, (lane + i) % 3, 140 + i * 60);
    gap = 640;
  } else {                                          // rare memo gem guarded by trackers
    const lane = r.int(3); add(T.MEMO, lane, 60);
    add(T.TRACKER, lane, -60); add(T.TRACKER, (lane + 1) % 3, 160);
    gap = 360;
  }
  g.nextSpawn = g.distance + (gap + 90 + r.int(120)) * FX;
}

/** Advance one tick. move: -1 (up), +1 (down) or 0. Only used on INPUT_STEP ticks. */
export function step(g, move = 0) {
  if (g.over) return g;
  g.events.length = 0;
  if (move && g.tick % INPUT_STEP === 0) {
    const nl = g.lane + move;
    if (nl >= 0 && nl < LANES) { g.lane = nl; g.events.push('move'); }
  }
  const v = speedAt(g.tick);
  g.distance += v;
  while (g.distance >= g.nextSpawn) spawnPattern(g);
  for (const o of g.objects) o.x -= v;
  if (g.shield > 0) g.shield--;
  if (g.invuln > 0) g.invuln--;
  for (const o of g.objects) {
    if (o.hit || o.lane !== g.lane) continue;
    if (Math.abs(o.x - PLAYER_X) > HIT_R) continue;
    o.hit = true;
    if (o.type === T.COIN) { const p = g.shield > 0 ? 20 : 10; g.score += p; g.coins++; g.events.push('coin'); }
    else if (o.type === T.MEMO) { g.score += 50; g.events.push('memo'); }
    else if (o.type === T.SHIELD) { g.shield = SHIELD_TICKS; g.shieldsUsed++; g.events.push('shield'); }
    else if (o.type === T.TRACKER) {
      if (g.shield > 0) { g.score += 15; g.dodged++; g.events.push('pass'); }
      else if (g.invuln > 0) { /* blinking after a hit */ }
      else { g.lives--; g.invuln = INVULN_TICKS; g.events.push('hit'); }
    }
  }
  g.objects = g.objects.filter(o => o.x > -80 * FX && !(o.hit && o.type !== T.TRACKER));
  g.tick++;
  if (g.tick % 64 === 0) g.score += 1;            // distance points
  if (g.lives <= 0) { g.over = true; g.events.push('over'); }
  else if (g.tick >= RUN_TICKS) { g.over = true; g.finished = true; g.score += 200; g.events.push('confirmed'); }
  return g;
}

/** Replay a full run from an input log [{t, d}] and return the final state. */
export function replay(seed, moves, onTick) {
  const g = newGame(seed); let i = 0;
  while (!g.over) {
    let m = 0;
    if (i < moves.length && moves[i].t === g.tick) { m = moves[i].d; i++; }
    else if (i < moves.length && moves[i].t < g.tick) throw new Error('input log out of order');
    step(g, m);
    if (onTick) onTick(g);
  }
  if (i < moves.length) throw new Error('input log has moves after the run ended');
  return g;
}

// ---------- compact input log ----------
// Each move = LEB128 varint of (deltaQuanta * 2 + dirBit), quanta = tick / 4.
// A typical 75 s run is 100-200 bytes, so it fits in a 512-byte Zcash memo.
export function encodeMoves(moves) {
  const out = []; let prev = 0;
  for (const { t, d } of moves) {
    if (t % INPUT_STEP) throw new Error('move not on input step');
    const q = t / INPUT_STEP, dq = q - prev;
    if (dq < 0 || (dq === 0 && out.length)) throw new Error('moves must be strictly increasing');
    let v = dq * 2 + (d > 0 ? 1 : 0);
    do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; out.push(b); } while (v);
    prev = q;
  }
  let bin = ''; for (const b of out) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeMoves(s) {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('bad move encoding');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const moves = []; let q = 0, v = 0, sh = 0;
  for (let i = 0; i < bin.length; i++) {
    const b = bin.charCodeAt(i); v |= (b & 0x7f) << sh; sh += 7;
    if (!(b & 0x80)) { q += v >>> 1; moves.push({ t: q * INPUT_STEP, d: v & 1 ? 1 : -1 }); v = 0; sh = 0; }
    if (sh > 28) throw new Error('bad varint');
  }
  if (sh) throw new Error('truncated move log');
  return moves;
}

// ---------- run proof memo ----------
// SR1|h=<height>|s=<score>|n=<nick>|m=<moves>[|a=<prize address>]
export function buildMemo({ height, score, nick, moves, address }) {
  const n = String(nick || 'anon').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12) || 'anon';
  let m = `${VERSION}|h=${height}|s=${score}|n=${n}|m=${encodeMoves(moves)}`;
  if (address) m += `|a=${address.trim()}`;
  return m;
}
export function parseMemo(text) {
  const parts = String(text).trim().split('|');
  if (parts[0] !== VERSION) throw new Error('not a Shielded Runner memo');
  const f = {};
  for (const p of parts.slice(1)) { const i = p.indexOf('='); if (i < 1) throw new Error('bad field'); f[p.slice(0, i)] = p.slice(i + 1); }
  if (!/^\d+$/.test(f.h || '') || !/^\d+$/.test(f.s || '') || f.m == null) throw new Error('missing h, s or m');
  return { height: +f.h, score: +f.s, nick: f.n || 'anon', moves: decodeMoves(f.m), address: f.a || '' };
}

/** Verify a memo against the block hash at its height. */
export function verifyMemo(text, blockHash) {
  const p = parseMemo(text);
  let g;
  try { g = replay(roundSeed(p.height, blockHash), p.moves); }
  catch (e) { return { ...p, replayScore: '-', ok: false, reason: e.message }; }  // e.g. moves after the run ended = wrong block
  const ok = g.score === p.score;
  return { ...p, replayScore: g.score, ok, reason: ok ? '' : 'score does not match replay', finished: g.finished, coins: g.coins, lives: g.lives };
}

/** Daily round: one round every 1152 blocks (about one day at 75 s blocks). */
export const ROUND_BLOCKS = 1152;
export const roundHeight = tip => tip - (tip % ROUND_BLOCKS);
