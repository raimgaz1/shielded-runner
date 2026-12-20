// Renders the demo video from the real game code (engine + renderer + ZIP-321 helpers).
// Usage: node tools/render-video.mjs <out.mp4> <events.json>
// Needs @napi-rs/canvas and ffmpeg. Gameplay is the demo bot playing a real run.
import { createCanvas } from '/opt/node-tools/node_modules/@napi-rs/canvas/index.js';
import { spawn } from 'child_process';
import fs from 'fs';
import { roundSeed, newGame, step, buildMemo, verifyMemo, RUN_TICKS, TPS } from '../src/engine.js';
import { draw, newView, onEvents, W, H } from '../src/render.js';
import { buildURI, parseAmount } from '../src/zcash.js';
import { playBot } from './bot.mjs';
import qrcode from '../vendor/qrcode.mjs';

const [, , OUT = '/home/user/sr-video/demo.mp4', EVOUT = '/home/user/sr-video/events.json'] = process.argv;
const FPS = 30, OW = 1280, OH = 720, S = OW / W;
const c = createCanvas(OW, OH), ctx = c.getContext('2d');
const F = 'Inter, Arial, sans-serif';
const ORG = 'ztestsapling10yy2ex5dcqkclhc7z7yrnjq2z6feyjad56ptwlfgmy77dmaqqrl9gyhprdx59qgmsnyfska2kez';
const HEIGHT = 3168000, HASH = ('0000000000' + '5eedc0de'.repeat(7)).slice(0, 64);
const seed = roundSeed(HEIGHT, HASH);
const best = playBot(seed, { skill: 1 });
const memo = buildMemo({ height: HEIGHT, score: best.g.score, nick: 'RAIM', moves: best.moves });
const uri = buildURI([{ address: ORG, amount: parseAmount('0.001'), memo, message: `Shielded Runner entry, block ${HEIGHT}` }]);
const others = [['AIGERIM', 0.7], ['DANIYAR', 0.5]].map(([n, k]) => { const r = playBot(seed, { skill: k }); return { nick: n, score: r.g.score, memo: buildMemo({ height: HEIGHT, score: r.g.score, nick: n, moves: r.moves }) }; });
const cheat = buildMemo({ height: HEIGHT, score: others[1].score + 900, nick: 'CHEATER', moves: playBot(seed, { skill: 0.5 }).moves });
const rows = [{ nick: 'RAIM', memo }, ...others, { nick: 'CHEATER', memo: cheat }].map(r => ({ ...r, v: verifyMemo(r.memo, HASH) }))
  .sort((a, b) => (b.v.ok - a.v.ok) || (b.v.score - a.v.score));
const prizeURI = buildURI(rows.filter(r => r.v.ok).slice(0, 3).map((r, i) => ({ address: ORG, amount: parseAmount(['0.5', '0.3', '0.2'][i]), memo: `Shielded Runner prize #${i + 1}, block ${HEIGHT}. Congrats ${r.nick}!` })));

function qrCanvas(text, size) {
  const q = qrcode(0, 'L'); q.addData(text); q.make(); const n = q.getModuleCount(), m = size / (n + 4);
  const qc = createCanvas(size, size), x = qc.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(Math.floor((k + 2) * m), Math.floor((r + 2) * m), Math.ceil(m), Math.ceil(m));
  return qc;
}
const qrEntry = qrCanvas(uri, 300), qrPrize = qrCanvas(prizeURI, 300);

// ---------- helpers ----------
const ease = x => x < 0 ? 0 : x > 1 ? 1 : 1 - (1 - x) ** 3;
function bg() { const g = ctx.createLinearGradient(0, 0, 0, OH); g.addColorStop(0, '#120c2a'); g.addColorStop(1, '#0b0819'); ctx.fillStyle = g; ctx.fillRect(0, 0, OW, OH);
  ctx.fillStyle = 'rgba(255,210,74,0.06)'; ctx.beginPath(); ctx.arc(1100, 120, 260, 0, 7); ctx.fill(); }
function text(s, x, y, size, col = '#ece9ff', weight = 'bold', align = 'left', a = 1) { ctx.globalAlpha = a; ctx.fillStyle = col; ctx.font = `${weight} ${size}px ${F}`; ctx.textAlign = align; ctx.fillText(s, x, y); ctx.globalAlpha = 1; }
function wrapMono(s, x, y, w, size, col, maxLines = 99) {
  ctx.font = `${size}px DejaVu Sans Mono, monospace`; ctx.fillStyle = col; ctx.textAlign = 'left';
  const cw = ctx.measureText('M').width, per = Math.floor(w / cw); let line = 0;
  for (let i = 0; i < s.length && line < maxLines; i += per, line++) ctx.fillText(s.slice(i, i + per) + (line === maxLines - 1 && i + per < s.length ? '…' : ''), x, y + line * size * 1.35);
  return y + line * size * 1.35;
}
function box(x, y, w, h, col = '#161033', stroke = '#2c2257') { ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
function caption(s, a = 1) {
  if (!s) return; ctx.font = `bold 30px ${F}`; const w = ctx.measureText(s).width + 48;
  ctx.globalAlpha = a; ctx.fillStyle = 'rgba(8,6,20,0.82)'; ctx.beginPath(); ctx.roundRect(OW / 2 - w / 2, OH - 92, w, 58, 14); ctx.fill();
  text(s, OW / 2, OH - 52, 30, '#fff', 'bold', 'center', a); ctx.globalAlpha = 1;
}
const fade = (t, d) => Math.min(1, t / 0.4, (d - t) / 0.4);

// ---------- scenes ----------
const events = [];
let gameState = null, view = null, gameTick = 0;
function gameSeg(fromTick, toTick, caps) {
  const ticks = toTick - fromTick, dur = ticks / TPS;
  return { dur, start() { if (!gameState || fromTick < gameState.tick) { gameState = newGame(seed); view = newView(); gameTick = 0; }
      // fast-forward silently to fromTick
      while (gameState.tick < fromTick) { step(gameState, nextMove(gameState.tick)); onEvents(view, gameState); }
      view.parts = []; view.popups = []; },
    draw(t, t0) {
      const target = Math.min(toTick, fromTick + Math.round(t * TPS));
      while (gameState.tick < target && !gameState.over) { step(gameState, nextMove(gameState.tick)); onEvents(view, gameState); for (const e of gameState.events) if (e !== 'move') events.push({ t: t0 + (gameState.tick - fromTick) / TPS, e }); }
      ctx.save(); ctx.scale(S, S); draw(ctx, gameState, view, { label: 'DAILY ROUND', height: HEIGHT }); ctx.restore();
      const cap = caps.find(k => t >= k[0] && t < k[1]); if (cap) caption(cap[2], Math.min(1, (t - cap[0]) / 0.3, (cap[1] - t) / 0.3));
    } };
}
const moveAt = new Map(best.moves.map(m => [m.t, m.d]));
const nextMove = tick => moveAt.get(tick) || 0;

const scenes = [
  { dur: 7, draw(t) { bg();
      ctx.save(); ctx.scale(S, S); const g = newGame(seed); g.tick = Math.floor(t * 60); const v = newView(); ctx.translate(0, 0); ctx.restore();
      const a = ease(t / 1.2);
      text('Shielded Runner', OW / 2, 300, 84, '#ffd24a', '800', 'center', a);
      text('a provably fair arcade game on Zcash', OW / 2, 370, 36, '#ece9ff', '600', 'center', ease((t - 0.6) / 1));
      text('Zcash Build Weekend Kazakhstan  ·  Games & Entertainment', OW / 2, 470, 24, '#a9a3d6', '500', 'center', ease((t - 1.4) / 1));
      text('by Raim Gaziev', OW / 2, 510, 24, '#a9a3d6', '500', 'center', ease((t - 1.8) / 1)); } },
  { dur: 11, draw(t) { bg(); text('Online game leaderboards have three problems', 80, 130, 44, '#fff', '800', 'left', ease(t / 0.6));
      const items = [['Scores can be faked', 'the server just trusts the number you send', '#ff4d6d'], ['Levels can be learned in advance', 'or generated by the organizer in someone\u2019s favour', '#ff4d6d'], ['Players give up their identity', 'email, phone or a public wallet to get a prize', '#ff4d6d']];
      items.forEach(([h, s, c2], i) => { const a = ease((t - 1 - i * 1.4) / 0.6); text('✗  ' + h, 100, 240 + i * 110, 36, c2, '700', 'left', a); text(s, 152, 282 + i * 110, 26, '#a9a3d6', '500', 'left', a); });
      text('Zcash fixes all three.', 80, 640, 40, '#5ff2ff', '800', 'left', ease((t - 6.5) / 0.6)); } },
  { dur: 9, draw(t) { bg(); text('1. The track comes from a Zcash block', 80, 120, 44, '#fff', '800', 'left', ease(t / 0.6));
      box(80, 170, 1120, 120); ctx.globalAlpha = ease((t - 0.8) / 0.6);
      wrapMono(`seed = SHA-256("ShieldRunner/v1/${HEIGHT}/" + blockHash)`, 110, 225, 1060, 26, '#ffd24a');
      wrapMono('daily round = every block height divisible by 1152 (~1 day)', 110, 265, 1060, 22, '#a9a3d6'); ctx.globalAlpha = 1;
      const pts = ['Nobody can know the track before the block is mined', 'Everyone plays exactly the same track that day', 'The organizer can\u2019t tune it for a friend'];
      pts.forEach((p, i) => text('✓  ' + p, 100, 380 + i * 64, 32, '#7dffa8', '600', 'left', ease((t - 2.2 - i * 1.2) / 0.5)));
      text('Demo uses a sample hash; the live game reads a real block or takes one you paste.', 80, 650, 22, '#a9a3d6', '500', 'left', ease((t - 5.5) / 0.5)); } },
  gameSeg(0, 60 * 22, [[0.5, 6, 'Zee the courier robot: collect coins, dodge tracker drones'], [6.5, 13, 'Grab a shield to go unseen: drones can\u2019t track you'], [13.5, 21.5, 'One run = 75 seconds = one Zcash block']]),
  gameSeg(RUN_TICKS - 60 * 8, RUN_TICKS, [[0.3, 6, 'It gets faster as the next block gets closer'], [6.2, 8, 'Block confirmed!']]),
  { dur: 4, draw(t) { // freeze last game frame + score
      ctx.save(); ctx.scale(S, S); draw(ctx, gameState, view, { label: 'DAILY ROUND', height: HEIGHT }); ctx.restore();
      ctx.fillStyle = `rgba(8,6,20,${0.75 * ease(t / 0.5)})`; ctx.fillRect(0, 0, OW, OH);
      text(`Score ${best.g.score}`, OW / 2, 330, 80, '#ffd24a', '800', 'center', ease(t / 0.6));
      text(`${best.g.coins} coins · ${best.g.dodged} unseen passes · ${best.moves.length} lane changes`, OW / 2, 400, 30, '#ece9ff', '600', 'center', ease((t - 0.5) / 0.6)); } },
  { dur: 15, draw(t) { bg(); text('2. Your run goes into an encrypted Zcash memo', 60, 90, 42, '#fff', '800', 'left', ease(t / 0.6));
      box(60, 125, 820, 470); ctx.globalAlpha = ease((t - 0.6) / 0.6);
      text(`Memo  (${new TextEncoder().encode(memo).length} / 512 bytes)`, 90, 170, 24, '#a9a3d6', '600');
      let y = wrapMono(memo, 90, 210, 760, 20, '#ffd24a', 5);
      text('ZIP-321 payment request to the organizer\u2019s shielded address', 90, y + 30, 24, '#a9a3d6', '600');
      wrapMono(uri, 90, y + 70, 760, 17, '#ece9ff', 9); ctx.globalAlpha = 1;
      ctx.globalAlpha = ease((t - 1.5) / 0.6); ctx.drawImage(qrEntry, 920, 160, 300, 300); text('scan with any testnet wallet', 1070, 495, 20, '#a9a3d6', '500', 'center'); ctx.globalAlpha = 1;
      const caps = [[2, 7, 'Every lane change is packed into ~2 bytes'], [7.2, 11, 'Score, nickname and moves travel in a shielded memo'], [11.2, 15, 'Only the organizer can read it. Observers see nothing.']];
      const cp = caps.find(k => t >= k[0] && t < k[1]); if (cp) caption(cp[2], Math.min(1, (t - cp[0]) / 0.3, (cp[1] - t) / 0.3)); } },
  { dur: 14, draw(t) { bg(); text('3. The organizer verifies every score by replay', 60, 90, 42, '#fff', '800', 'left', ease(t / 0.6));
      box(60, 130, 1160, 80 + rows.length * 70);
      ['#', 'Player', 'Claimed', 'Replayed', 'Result'].forEach((h, i) => text(h, [90, 160, 480, 680, 880][i], 175, 22, '#a9a3d6', '600'));
      rows.forEach((r, i) => { const a = ease((t - 1 - i * 0.9) / 0.5), y = 240 + i * 70;
        text(r.v.ok ? String(i + 1) : '–', 90, y, 30, '#ece9ff', '700', 'left', a); text(r.nick, 160, y, 30, '#ece9ff', '700', 'left', a);
        text(String(r.v.score), 480, y, 30, '#ece9ff', '600', 'left', a); text(String(r.v.replayScore), 680, y, 30, '#ece9ff', '600', 'left', a);
        text(r.v.ok ? '✓ verified' : '✗ faked score', 880, y, 30, r.v.ok ? '#7dffa8' : '#ff4d6d', '800', 'left', a); });
      const caps = [[1, 6, 'Deterministic engine: same block + same moves = same score'], [6.2, 10.5, 'CHEATER claimed +900 points: the replay says no'], [10.7, 14, 'Any run can be watched again from its memo']];
      const cp = caps.find(k => t >= k[0] && t < k[1]); if (cp) caption(cp[2], Math.min(1, (t - cp[0]) / 0.3, (cp[1] - t) / 0.3)); } },
  { dur: 12, draw(t) { bg(); text('4. Prizes: one shielded payment for the top 3', 60, 90, 42, '#fff', '800', 'left', ease(t / 0.6));
      box(60, 125, 820, 470); ctx.globalAlpha = ease((t - 0.6) / 0.6);
      text('Multi-payment ZIP-321 request (address.1, amount.1, memo.1 …)', 90, 170, 22, '#a9a3d6', '600');
      wrapMono(prizeURI.replace(/&/g, ' &'), 90, 210, 760, 15, '#ece9ff', 22); ctx.globalAlpha = 1;
      ctx.globalAlpha = ease((t - 1.5) / 0.6); ctx.drawImage(qrPrize, 920, 160, 300, 300); ctx.globalAlpha = 1;
      const caps = [[1.5, 6.5, 'Winners add their own shielded address to the memo, if they want'], [6.7, 12, 'No emails, no phone numbers, no public wallets']];
      const cp = caps.find(k => t >= k[0] && t < k[1]); if (cp) caption(cp[2], Math.min(1, (t - cp[0]) / 0.3, (cp[1] - t) / 0.3)); } },
  { dur: 13, draw(t) { bg(); text('What Zcash gives this game', 80, 110, 46, '#ffd24a', '800', 'left', ease(t / 0.6));
      const pts = [['Fairness', 'tracks from unpredictable block hashes'], ['Privacy', 'scores, names and payouts inside shielded memos'], ['Trustless scores', 'anyone holding the memo can replay and check'], ['One-tap payments', 'ZIP-321 links and QR codes for entry and prizes']];
      pts.forEach(([h, s], i) => { const a = ease((t - 0.8 - i * 0.9) / 0.5); text(h, 100, 200 + i * 90, 36, '#5ff2ff', '800', 'left', a); text(s, 480, 200 + i * 90, 30, '#ece9ff', '500', 'left', a); });
      text('Runs in the browser · no keys, no seed phrases · testnet only · MIT license · 10 automated tests', 80, 600, 24, '#a9a3d6', '500', 'left', ease((t - 5) / 0.6));
      text('Shielded Runner', 80, 665, 34, '#ffd24a', '800', 'left', ease((t - 6) / 0.6)); } },
];

// ---------- render ----------
const total = scenes.reduce((s, x) => s + x.dur, 0);
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${OW}x${OH}`, '-r', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-tune', 'animation', '-pix_fmt', 'yuv420p', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
let t0 = 0;
for (const sc of scenes) {
  if (sc.start) sc.start();
  const n = Math.round(sc.dur * FPS);
  for (let f = 0; f < n; f++) {
    const t = f / FPS; ctx.save(); sc.draw(t, t0); ctx.restore();
    const a = fade(t, sc.dur); if (a < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, a)})`; ctx.fillRect(0, 0, OW, OH); }
    if (!ff.stdin.write(Buffer.from(c.data().buffer))) await new Promise(r => ff.stdin.once('drain', r));
  }
  t0 += sc.dur;
}
ff.stdin.end(); await new Promise(r => ff.on('close', r));
fs.writeFileSync(EVOUT, JSON.stringify({ total, events, scenes: scenes.map(s => s.dur) }));
console.log('done', total, 's,', events.length, 'events, score', best.g.score);
