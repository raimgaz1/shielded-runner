// Shielded Runner — browser app: menus, game loop, input, ZIP-321 submission, verification.
import { roundSeed, newGame, step, replay, buildMemo, parseMemo, verifyMemo, roundHeight, RUN_TICKS, TPS, INPUT_STEP } from './src/engine.js';
import { draw, newView, onEvents, W, H } from './src/render.js';
import { fetchTip, fetchBlockHash, rememberHash } from './src/chain.js';
import { buildURI, checkAddress, parseAmount } from './src/zcash.js';
import { playBot } from './tools/bot.mjs';
import qrcode from './vendor/qrcode.mjs';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Default receiver: the example testnet address from the ZIP-321 spec. Organizers pass ?to=.
const ORG = params.get('to') || 'ztestsapling10yy2ex5dcqkclhc7z7yrnjq2z6feyjad56ptwlfgmy77dmaqqrl9gyhprdx59qgmsnyfska2kez';
const FEE = params.get('fee') || '0.001';
$('org-addr').textContent = ORG + `\nentry fee: ${FEE} TAZ  (${checkAddress(ORG).valid ? checkAddress(ORG).kind + ', ' + checkAddress(ORG).network : 'INVALID address'})`;

// ---------- tabs ----------
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab !== 'play') stopLoop();
});

// ---------- sound (tiny WebAudio blips, no files) ----------
let ac = null;
function blip(freq, dur = 0.08, type = 'square', vol = 0.06, slide = 0) {
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
  } catch { /* audio is optional */ }
}
const SFX = { coin: () => blip(1320, 0.07, 'square', 0.04), memo: () => { blip(880, 0.1); setTimeout(() => blip(1760, 0.12), 70); }, shield: () => blip(440, 0.35, 'sine', 0.08, 3), pass: () => blip(660, 0.08, 'triangle'), hit: () => blip(160, 0.3, 'sawtooth', 0.09, 0.5), move: () => blip(300, 0.03, 'triangle', 0.02), confirmed: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.18, 'square', 0.05), i * 110)), over: () => blip(200, 0.6, 'sawtooth', 0.07, 0.3) };

// ---------- game state ----------
const canvas = $('game'), ctx = canvas.getContext('2d');
let round = null;     // {height, hash, seed, label}
let lastRun = null, replayBack = 'menu';
let game = null, view = null, moves = [], pendingMove = 0, raf = 0, last = 0, acc = 0, paused = false, mode = 'play', replayMoves = null, replayIdx = 0;

function show(id) { ['menu', 'stage', 'result'].forEach(x => $(x).classList.toggle('hidden', x !== id)); }
function stopLoop() { cancelAnimationFrame(raf); raf = 0; }

async function startRound(r, opts = {}) {
  round = r; mode = opts.replay ? 'replay' : 'play'; replayMoves = opts.replay || null; replayIdx = 0;
  game = newGame(r.seed); view = newView(); if (mode === 'play') moves = []; pendingMove = 0; paused = false; replayBack = opts.back || 'menu';
  show('stage'); stopLoop();
  draw(ctx, game, view, hudOpts());
  if (mode === 'play') {
    const cd = $('countdown'); cd.classList.remove('hidden');
    for (const n of ['3', '2', '1']) { cd.textContent = n; blip(440, 0.1); await new Promise(res => setTimeout(res, 600)); }
    cd.textContent = 'GO'; blip(880, 0.15); setTimeout(() => cd.classList.add('hidden'), 400);
  }
  last = performance.now(); acc = 0; raf = requestAnimationFrame(loop);
}
const hudOpts = () => ({ label: mode === 'replay' ? 'REPLAY' : round.label, height: round.height });

function loop(now) {
  raf = requestAnimationFrame(loop);
  if (paused) { last = now; return; }
  acc += Math.min(100, now - last); last = now;
  const dt = 1000 / TPS;
  while (acc >= dt && !game.over) {
    let m = 0;
    if (game.tick % INPUT_STEP === 0) {
      if (mode === 'replay') { if (replayIdx < replayMoves.length && replayMoves[replayIdx].t === game.tick) m = replayMoves[replayIdx++].d; }
      else if (pendingMove) { m = pendingMove; pendingMove = 0; const nl = game.lane + m; if (nl >= 0 && nl < 3) moves.push({ t: game.tick, d: m }); else m = 0; }
    }
    step(game, m); onEvents(view, game);
    for (const e of game.events) SFX[e] && SFX[e]();
    acc -= dt;
  }
  draw(ctx, game, view, hudOpts());
  if (game.over) { stopLoop(); setTimeout(endRun, 900); }
}

// ---------- input ----------
function queueMove(d) { if (!game || game.over || mode !== 'play' || paused) return; pendingMove = d; }
addEventListener('keydown', e => {
  if ($('stage').classList.contains('hidden')) return;
  if (['ArrowUp', 'KeyW'].includes(e.code)) { queueMove(-1); e.preventDefault(); }
  if (['ArrowDown', 'KeyS'].includes(e.code)) { queueMove(1); e.preventDefault(); }
  if (e.code === 'Space' && mode === 'play' && game && !game.over) { paused = !paused; $('pause').classList.toggle('hidden', !paused); e.preventDefault(); }
});
// tap above Zee to move up, below to move down
canvas.addEventListener('pointerdown', e => { const r = canvas.getBoundingClientRect(); const y = (e.clientY - r.top) * H / r.height; queueMove(y < view.y ? -1 : 1); e.preventDefault(); });

// ---------- menu ----------
$('btn-practice').onclick = () => {
  const h = new Uint8Array(32); crypto.getRandomValues(h);
  const hash = [...h].map(b => b.toString(16).padStart(2, '0')).join('');
  startRound({ height: 0, hash, seed: roundSeed(0, hash), label: 'PRACTICE', practice: true });
};
$('btn-daily').onclick = async () => {
  const st = $('daily-status'); st.textContent = 'Reading the latest Zcash block…';
  try {
    const tip = await fetchTip(); const h = roundHeight(tip.height);
    const hash = await fetchBlockHash(h);
    st.textContent = `Tip #${tip.height}. Today's round: block #${h}.`;
    startRound({ height: h, hash, seed: roundSeed(h, hash), label: 'DAILY ROUND' });
  } catch (e) {
    st.innerHTML = `Couldn't reach the block explorer (${e.message}). Use “Pick a block” and paste a height and hash from any Zcash explorer.`;
  }
};
$('btn-custom').onclick = async () => {
  const h = parseInt($('in-height').value, 10); let hash = $('in-hash').value.trim().toLowerCase();
  const cs = $('custom-status'); if (!(h >= 0)) { cs.textContent = 'Enter a block height.'; return; }
  try {
    if (!hash) hash = await fetchBlockHash(h);
    const seed = roundSeed(h, hash); rememberHash(h, hash);
    startRound({ height: h, hash, seed, label: 'CHOSEN BLOCK' });
  } catch (e) { cs.textContent = 'Need a valid 64-character block hash (' + e.message + '). Copy it from any Zcash explorer.'; }
};

// ---------- results & ZIP-321 submission ----------
function endRun() {
  if (mode === 'replay') {
    const cd = $('countdown'); cd.classList.remove('hidden'); cd.style.fontSize = '40px';
    cd.textContent = `Replay: ${game.score} points`;
    setTimeout(() => { cd.classList.add('hidden'); cd.style.fontSize = '';
      if (replayBack === 'verify') { show('menu'); document.querySelector('nav button[data-tab=verify]').click(); } else show(replayBack); }, 2200);
    return;
  }
  show('result');
  const g = game; lastRun = { round, game: g, moves: moves.slice() };
  $('res-title').textContent = g.finished ? 'Block confirmed! You made it.' : 'Tracked down…';
  $('res-stats').innerHTML = [['Score', g.score], ['Coins', g.coins], ['Unseen passes', g.dodged], ['Shields', g.shieldsUsed], ['Time', `${Math.floor(g.tick / TPS)} s`], ['Lane changes', moves.length]]
    .map(([k, v]) => `<div class="stat"><b>${v}</b>${k}</div>`).join('');
  $('res-submit').classList.toggle('hidden', !!round.practice);
  $('res-practice').classList.toggle('hidden', !round.practice);
  $('in-nick').value ||= localStorage.getItem('sr-nick') || '';
  updateSubmission();
}
function updateSubmission() {
  if (!lastRun || lastRun.round.practice) return;
  const { round, game, moves } = lastRun;
  const nick = $('in-nick').value; localStorage.setItem('sr-nick', nick);
  const prize = $('in-prize').value.trim(); let warn = '';
  if (prize) { const c = checkAddress(prize); if (!c.valid) warn = 'Prize address looks wrong: ' + c.reason; else if (!c.shielded) warn = 'Use a shielded address for prizes.'; }
  let memo = buildMemo({ height: round.height, score: game.score, nick, moves, address: prize && !warn ? prize : '' });
  const bytes = new TextEncoder().encode(memo).length;
  if (bytes > 512) { memo = buildMemo({ height: round.height, score: game.score, nick, moves }); warn = 'Prize address left out: the memo would be over 512 bytes.'; }
  $('memo-bytes').textContent = new TextEncoder().encode(memo).length;
  $('memo-text').textContent = memo;
  $('addr-warn').textContent = warn;
  try {
    const uri = buildURI([{ address: ORG, amount: parseAmount(FEE), memo, message: `Shielded Runner entry, block ${round.height}` }]);
    $('uri-text').textContent = uri; $('btn-open-uri').href = uri; renderQR($('qr'), uri);
  } catch (e) { $('uri-text').textContent = 'Error: ' + e.message; }
}
['in-nick', 'in-prize'].forEach(id => $(id).addEventListener('input', updateSubmission));
function renderQR(el, text) {
  const q = qrcode(0, 'L'); q.addData(text); q.make();
  el.innerHTML = q.createImgTag(4, 0);
}
const copy = (txt, btn) => navigator.clipboard.writeText(txt).then(() => { const o = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => btn.textContent = o, 1200); });
$('btn-copy-uri').onclick = e => copy($('uri-text').textContent, e.target);
$('btn-copy-memo').onclick = e => copy($('memo-text').textContent, e.target);
$('btn-again').onclick = () => { const r = lastRun ? lastRun.round : round; if (r.practice) $('btn-practice').click(); else startRound(r); };
$('btn-menu').onclick = () => { stopLoop(); show('menu'); };
$('btn-watch').onclick = () => { if (lastRun) startRound(lastRun.round, { replay: lastRun.moves, back: 'result' }); };

// ---------- organizer: verify & prizes ----------
let board = [];
$('btn-verify').onclick = async () => {
  const lines = $('memos').value.split('\n').map(s => s.trim()).filter(Boolean);
  const override = $('v-hash').value.trim().toLowerCase();
  const st = $('v-status'); st.textContent = 'Replaying…'; board = [];
  for (const line of lines) {
    let row = { line, nick: '?', height: '?', score: '?', replay: '-', ok: false, err: '' };
    try {
      const p = parseMemo(line); Object.assign(row, { nick: p.nick, height: p.height, score: p.score, address: p.address });
      const hash = override || await fetchBlockHash(p.height);
      const v = verifyMemo(line, hash); Object.assign(row, { replay: v.replayScore, ok: v.ok, err: v.reason, hash, moves: p.moves });
    } catch (e) { row.err = e.message; }
    board.push(row);
  }
  board.sort((a, b) => (b.ok - a.ok) || ((+b.score || 0) - (+a.score || 0)));
  const tb = $('board').querySelector('tbody'); tb.innerHTML = '';
  board.forEach((r, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.ok ? i + 1 : '–'}</td><td></td><td>${r.height}</td><td>${r.score}</td><td>${r.replay}</td><td class="${r.ok ? 'ok' : 'bad'}">${r.ok ? '✓ verified' : '✗ ' + (r.err || 'score does not match replay')}</td><td></td>`;
    tr.children[1].textContent = r.nick + (r.address ? ' 🏆' : '');
    if (r.ok) { const b = document.createElement('button'); b.textContent = 'Watch'; b.onclick = () => watchRow(r); tr.children[6].append(b); }
    tb.append(tr);
  });
  $('board').classList.remove('hidden'); $('prize').classList.remove('hidden');
  st.textContent = `${board.filter(r => r.ok).length} of ${board.length} runs verified.`;
};
function watchRow(r) {
  document.querySelector('nav button[data-tab=play]').click();
  startRound({ height: r.height, hash: r.hash, seed: roundSeed(r.height, r.hash), label: 'REPLAY' }, { replay: r.moves, back: 'verify' });
}
$('btn-prize').onclick = () => {
  const winners = board.filter(r => r.ok && r.address).slice(0, 3);
  const amounts = [$('p1').value, $('p2').value, $('p3').value];
  if (!winners.length) { $('prize-uri').textContent = 'No verified runs with a prize address yet.'; return; }
  try {
    const uri = buildURI(winners.map((w, i) => ({ address: w.address, amount: parseAmount(amounts[i]), memo: `Shielded Runner prize #${i + 1}, block ${w.height}, score ${w.score}. Congrats ${w.nick}!` })));
    $('prize-uri').textContent = uri; renderQR($('prize-qr'), uri);
    $('prize-note').textContent = `One shielded transaction pays ${winners.map(w => w.nick).join(', ')}. Only verified runs with a prize address are included.`;
  } catch (e) { $('prize-uri').textContent = 'Error: ' + e.message; }
};
// Sample data for judges: three bot runs on a demo block, one of them with a faked score.
$('btn-sample').onclick = () => {
  const h = 3168000;
  const demoHash = ('0000000000' + '5eedc0de'.repeat(7)).slice(0, 64);
  const seed = roundSeed(h, demoHash);
  const addrs = ['ztestsapling10yy2ex5dcqkclhc7z7yrnjq2z6feyjad56ptwlfgmy77dmaqqrl9gyhprdx59qgmsnyfska2kez', '', ''];
  const out = [['AIGERIM', 1], ['DANIYAR', 0.6], ['CHEATER', 0.4]].map(([nick, skill], i) => {
    const { g, moves } = playBot(seed, { skill });
    return buildMemo({ height: h, score: g.score + (nick === 'CHEATER' ? 900 : 0), nick, moves, address: addrs[i] });
  });
  $('memos').value = out.join('\n'); $('v-hash').value = demoHash; rememberHash(h, demoHash);
  $('v-status').textContent = 'Sample memos on a demo block hash (not a real block). The third one claims 900 extra points.';
};
