import test from 'node:test';
import assert from 'node:assert/strict';
import { roundSeed, newGame, step, replay, encodeMoves, decodeMoves, buildMemo, parseMemo, verifyMemo, roundHeight, RUN_TICKS } from '../src/engine.js';
import { buildURI, parseURI, parseAmount } from '../src/zcash.js';
import { playBot } from '../tools/bot.mjs';

const HASH = '0000000000' + '5eedc0de'.repeat(7).slice(0, 54);
const ORG = 'ztestsapling10yy2ex5dcqkclhc7z7yrnjq2z6feyjad56ptwlfgmy77dmaqqrl9gyhprdx59qgmsnyfska2kez';

test('seed depends on height and hash, and rejects bad hashes', () => {
  const a = roundSeed(100, HASH), b = roundSeed(101, HASH), c = roundSeed(100, HASH.replace(/^0/, '1'));
  assert.notDeepEqual(a, b); assert.notDeepEqual(a, c);
  assert.deepEqual(a, roundSeed(100, HASH.toUpperCase()));
  assert.throws(() => roundSeed(1, 'abc'));
});

test('same seed + same inputs = same game (determinism)', () => {
  const s = roundSeed(3168000, HASH);
  const r1 = playBot(s), r2 = playBot(s);
  assert.equal(r1.g.score, r2.g.score);
  const g = replay(s, r1.moves);
  assert.equal(g.score, r1.g.score); assert.equal(g.tick, r1.g.tick);
});

test('different blocks give different tracks', () => {
  const g1 = newGame(roundSeed(1, HASH)), g2 = newGame(roundSeed(2, HASH));
  for (let i = 0; i < 600; i++) { step(g1); step(g2); }
  assert.notDeepEqual(g1.objects.map(o => [o.type, o.lane]), g2.objects.map(o => [o.type, o.lane]));
});

test('a run never lasts longer than one block (75 s)', () => {
  const { g } = playBot(roundSeed(7, HASH));
  assert.ok(g.tick <= RUN_TICKS);
});

test('standing still gets you tracked', () => {
  const g = newGame(roundSeed(3168000, HASH));
  while (!g.over) step(g, 0);
  assert.ok(g.lives === 0 || g.finished);
});

test('move log round-trips and stays small', () => {
  const moves = [{ t: 0, d: 1 }, { t: 4, d: -1 }, { t: 400, d: 1 }, { t: 4000, d: -1 }];
  assert.deepEqual(decodeMoves(encodeMoves(moves)), moves);
  assert.throws(() => encodeMoves([{ t: 3, d: 1 }]));
  assert.throws(() => encodeMoves([{ t: 8, d: 1 }, { t: 8, d: 1 }]));
  const { moves: bm } = playBot(roundSeed(9, HASH));
  assert.ok(encodeMoves(bm).length < 300);
});

test('memo verifies, and a faked score is caught', () => {
  const s = roundSeed(3168000, HASH);
  const { g, moves } = playBot(s);
  const memo = buildMemo({ height: 3168000, score: g.score, nick: 'RAIM', moves, address: ORG });
  assert.ok(new TextEncoder().encode(memo).length <= 512);
  const v = verifyMemo(memo, HASH); assert.equal(v.ok, true); assert.equal(v.address, ORG);
  const fake = memo.replace(`|s=${g.score}|`, `|s=${g.score + 500}|`);
  assert.equal(verifyMemo(fake, HASH).ok, false);
  assert.equal(verifyMemo(memo, HASH.replace(/^0/, 'f')).ok, false);   // wrong block
  assert.throws(() => parseMemo('hello'));
});

test('memo travels inside a ZIP-321 payment request and comes back intact', () => {
  const { g, moves } = playBot(roundSeed(3168000, HASH));
  const memo = buildMemo({ height: 3168000, score: g.score, nick: 'RAIM', moves });
  const uri = buildURI([{ address: ORG, amount: parseAmount('0.001'), memo }]);
  const [p] = parseURI(uri);
  assert.equal(p.memo, memo); assert.equal(p.amount, 100000n);
  assert.equal(verifyMemo(p.memo, HASH).ok, true);
});

test('prize payout is one multi-payment ZIP-321 request', () => {
  const uri = buildURI([0, 1, 2].map(i => ({ address: ORG, amount: parseAmount(['0.5', '0.3', '0.2'][i]), memo: `prize #${i + 1}` })));
  const ps = parseURI(uri);
  assert.equal(ps.length, 3); assert.match(uri, /address\.2=/); assert.equal(ps[2].memo, 'prize #3');
});

test('daily round height', () => {
  assert.equal(roundHeight(3169151), 3168000); assert.equal(roundHeight(3169152), 3169152);
});
