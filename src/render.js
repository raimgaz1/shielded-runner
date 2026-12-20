// Shielded Runner — canvas renderer. Pure drawing on a 2D context, works in the
// browser and in Node (@napi-rs/canvas, for the demo video). Never changes game state.
import { FX, PLAYER_X, T, RUN_TICKS, TPS, SHIELD_TICKS } from './engine.js';

export const W = 960, H = 540;
const LANE_Y = [250, 345, 440];

export function newView() { return { y: LANE_Y[1], parts: [], popups: [], shake: 0, flash: 0, lastLane: 1 }; }

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
// deterministic pseudo-noise for scenery (not game logic)
const nz = i => { let x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Feed engine events into visual effects. Call once per engine tick. */
export function onEvents(view, g) {
  for (const e of g.events) {
    const px = PLAYER_X / FX, py = LANE_Y[g.lane];
    if (e === 'coin') { view.popups.push({ x: px, y: py - 40, txt: g.shield > 0 ? '+20' : '+10', c: '#ffd24a', life: 40 }); burst(view, px + 20, py, '#ffd24a', 8); }
    if (e === 'memo') { view.popups.push({ x: px, y: py - 40, txt: '+50 MEMO', c: '#c58bff', life: 60 }); burst(view, px + 20, py, '#c58bff', 18); }
    if (e === 'shield') { view.popups.push({ x: px, y: py - 50, txt: 'SHIELDED', c: '#5ff2ff', life: 70 }); burst(view, px, py, '#5ff2ff', 24); }
    if (e === 'pass') { view.popups.push({ x: px, y: py - 40, txt: '+15 UNSEEN', c: '#5ff2ff', life: 45 }); }
    if (e === 'hit') { view.shake = 14; view.flash = 10; view.popups.push({ x: px, y: py - 50, txt: 'TRACKED!', c: '#ff4d6d', life: 60 }); burst(view, px, py, '#ff4d6d', 20); }
    if (e === 'confirmed') { view.popups.push({ x: W / 2, y: 200, txt: 'BLOCK CONFIRMED +200', c: '#7dffa8', life: 120, big: true }); }
  }
}
function burst(view, x, y, c, n) {
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + nz(view.parts.length + i) * 0.6, s = 2 + nz(i * 7 + x) * 4; view.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 30 + (i % 10), c }); }
}

/** Draw one frame. frac (0..1) interpolates scenery between ticks. */
export function draw(ctx, g, view, opts = {}) {
  const t = g.tick, dist = g.distance / FX;
  // ease lane movement
  view.y += (LANE_Y[g.lane] - view.y) * 0.35;
  ctx.save();
  if (view.shake > 0) { ctx.translate((nz(t) - 0.5) * view.shake, (nz(t + 9) - 0.5) * view.shake); view.shake *= 0.85; if (view.shake < 0.5) view.shake = 0; }

  // sky
  const sk = ctx.createLinearGradient(0, 0, 0, H);
  const shielded = g.shield > 0;
  sk.addColorStop(0, shielded ? '#06213a' : '#0d0b24'); sk.addColorStop(0.55, shielded ? '#0a3550' : '#26164a'); sk.addColorStop(1, '#120c2a');
  ctx.fillStyle = sk; ctx.fillRect(-20, -20, W + 40, H + 40);
  // stars
  for (let i = 0; i < 60; i++) { const x = (nz(i) * W * 2 - dist * 0.03) % W; ctx.fillStyle = `rgba(255,255,255,${0.25 + nz(i + 3) * 0.6})`; ctx.fillRect((x + W) % W, nz(i + 5) * 170, 2, 2); }
  // moon-like block emblem
  ctx.fillStyle = 'rgba(255,210,74,0.12)'; ctx.beginPath(); ctx.arc(780, 90, 54, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,74,0.35)'; ctx.lineWidth = 3; ctx.strokeRect(756, 66, 48, 48);
  // skyline layers
  const layer = (speed, base, hmax, col, wcol, seedOff) => {
    const off = (dist * speed) % 80;
    ctx.fillStyle = col;
    for (let i = -1; i < 14; i++) {
      const idx = Math.floor(dist * speed / 80) + i + seedOff, bh = 40 + nz(idx) * hmax, bx = i * 80 - off;
      ctx.fillRect(bx, base - bh, 70, bh + 4);
      if (wcol) { ctx.fillStyle = wcol; for (let wy = base - bh + 10; wy < base - 10; wy += 16) for (let wx = 8; wx < 62; wx += 14) if (nz(idx * 31 + wy + wx) > 0.55) ctx.fillRect(bx + wx, wy, 6, 8); ctx.fillStyle = col; }
    }
  };
  layer(0.15, 210, 90, '#1b1440', null, 0);
  layer(0.35, 215, 120, '#241a52', 'rgba(255,210,74,0.35)', 100);

  // road
  const rd = ctx.createLinearGradient(0, 200, 0, H); rd.addColorStop(0, '#1a1236'); rd.addColorStop(1, '#0b0819');
  ctx.fillStyle = rd; ctx.fillRect(0, 200, W, H - 200);
  ctx.strokeStyle = shielded ? 'rgba(95,242,255,0.55)' : 'rgba(197,139,255,0.45)'; ctx.lineWidth = 2;
  for (const y of [204, 297, 392, 487]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 16; i++) { const x = ((i * 90 - dist) % 1440 + 1440) % 1440 - 90; for (const y of [297, 392]) ctx.fillRect(x, y - 2, 40, 4); }

  // objects
  for (const o of g.objects) {
    if (o.hit && o.type !== T.TRACKER) continue;
    const x = o.x / FX, y = LANE_Y[o.lane];
    if (x < -60 || x > W + 60) continue;
    if (o.type === T.COIN) drawCoin(ctx, x, y, t);
    else if (o.type === T.TRACKER) drawTracker(ctx, x, y, t, o, g);
    else if (o.type === T.SHIELD) drawShieldOrb(ctx, x, y, t);
    else drawMemo(ctx, x, y, t);
  }

  // player
  const blink = g.invuln > 0 && Math.floor(g.invuln / 5) % 2 === 0;
  if (!blink) drawZee(ctx, PLAYER_X / FX, view.y, t, g);

  // particles & popups
  for (const p of view.parts) { p.x += p.vx; p.y += p.vy; p.vy += 0.08; p.life--; ctx.globalAlpha = Math.max(0, p.life / 40); ctx.fillStyle = p.c; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); }
  ctx.globalAlpha = 1; view.parts = view.parts.filter(p => p.life > 0);
  ctx.textAlign = 'center';
  for (const p of view.popups) { p.life--; p.y -= 0.6; ctx.globalAlpha = Math.min(1, p.life / 20); ctx.fillStyle = p.c; ctx.font = `bold ${p.big ? 36 : 20}px Inter, Arial, sans-serif`; ctx.fillText(p.txt, p.x, p.y); }
  ctx.globalAlpha = 1; view.popups = view.popups.filter(p => p.life > 0);

  if (view.flash > 0) { ctx.fillStyle = `rgba(255,40,80,${view.flash / 30})`; ctx.fillRect(0, 0, W, H); view.flash--; }
  ctx.restore();
  drawHUD(ctx, g, opts);
}

function drawCoin(ctx, x, y, t) {
  const s = Math.abs(Math.cos(t * 0.08 + x * 0.01));
  ctx.save(); ctx.translate(x, y); ctx.scale(0.35 + 0.65 * s, 1);
  ctx.fillStyle = '#b8860b'; ctx.beginPath(); ctx.arc(0, 2, 15, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.stroke();
  ctx.fillStyle = '#7a5600'; ctx.font = 'bold 15px Inter, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Z', 0, 1);
  ctx.restore(); ctx.textBaseline = 'alphabetic';
}
function drawTracker(ctx, x, y, t, o, g) {
  const bob = Math.sin(t * 0.1 + o.id) * 5, yy = y - 8 + bob, ghost = g.shield > 0;
  ctx.save(); ctx.globalAlpha = ghost ? 0.45 : 1;
  // scan beam
  ctx.fillStyle = ghost ? 'rgba(95,242,255,0.08)' : 'rgba(255,77,109,0.16)';
  ctx.beginPath(); ctx.moveTo(x, yy + 10); ctx.lineTo(x - 26, y + 34); ctx.lineTo(x + 26, y + 34); ctx.closePath(); ctx.fill();
  // rotors
  ctx.strokeStyle = '#8a8fb5'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 26, yy - 20); ctx.lineTo(x + 26, yy - 20); ctx.stroke();
  ctx.fillStyle = '#c9cdea'; ctx.fillRect(x - 32 + Math.sin(t) * 4, yy - 23, 14, 3); ctx.fillRect(x + 18 - Math.sin(t) * 4, yy - 23, 14, 3);
  // body + eye
  ctx.fillStyle = '#3a2c5c'; rr(ctx, x - 22, yy - 16, 44, 30, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x, yy - 1, 13, 10, 0, 0, 7); ctx.fill();
  const look = Math.max(-5, Math.min(5, (PLAYER_X / FX - x) / 60));
  ctx.fillStyle = ghost ? '#5ff2ff' : '#ff4d6d'; ctx.beginPath(); ctx.arc(x + look, yy - 1, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#120c2a'; ctx.beginPath(); ctx.arc(x + look, yy - 1, 2.5, 0, 7); ctx.fill();
  if (o.hit && !ghost) { ctx.fillStyle = '#ff4d6d'; ctx.font = 'bold 12px Inter, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('REC', x, yy - 28); }
  ctx.restore();
}
function drawShieldOrb(ctx, x, y, t) {
  const p = 1 + Math.sin(t * 0.15) * 0.08;
  const gr = ctx.createRadialGradient(x, y, 2, x, y, 26 * p); gr.addColorStop(0, '#e9fdff'); gr.addColorStop(0.5, 'rgba(95,242,255,0.8)'); gr.addColorStop(1, 'rgba(95,242,255,0)');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, 26 * p, 0, 7); ctx.fill();
  ctx.strokeStyle = '#0a3550'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y - 11); ctx.lineTo(x + 9, y - 6); ctx.lineTo(x + 7, y + 6); ctx.lineTo(x, y + 12); ctx.lineTo(x - 7, y + 6); ctx.lineTo(x - 9, y - 6); ctx.closePath(); ctx.stroke();
}
function drawMemo(ctx, x, y, t) {
  ctx.save(); ctx.translate(x, y + Math.sin(t * 0.12) * 4); ctx.rotate(Math.sin(t * 0.05) * 0.2);
  ctx.fillStyle = '#c58bff'; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(15, 0); ctx.lineTo(0, 18); ctx.lineTo(-15, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#efe0ff'; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(6, 0); ctx.lineTo(0, 18); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
}
// Zee: an original little courier robot with a visor and a long scarf.
function drawZee(ctx, x, y, t, g) {
  const run = Math.sin(t * 0.45), sh = g.shield > 0;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, y + 32, 24, 6, 0, 0, 7); ctx.fill();
  // scarf
  ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 6, y - 10);
  ctx.quadraticCurveTo(x - 30, y - 14 + run * 4, x - 52, y - 4 + Math.sin(t * 0.3) * 8); ctx.stroke();
  // legs
  ctx.strokeStyle = '#d6d9f5'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(x - 6, y + 14); ctx.lineTo(x - 6 + run * 10, y + 30); ctx.moveTo(x + 6, y + 14); ctx.lineTo(x + 6 - run * 10, y + 30); ctx.stroke();
  // body
  ctx.fillStyle = '#eef0ff'; rr(ctx, x - 20, y - 24, 40, 42, 16); ctx.fill();
  ctx.fillStyle = '#c6c9ea'; rr(ctx, x - 20, y + 4, 40, 14, 7); ctx.fill();
  // visor
  ctx.fillStyle = sh ? '#5ff2ff' : '#2b1f57'; rr(ctx, x - 13, y - 17, 30, 14, 7); ctx.fill();
  ctx.fillStyle = sh ? '#ffffff' : '#ffd24a'; ctx.fillRect(x + 4, y - 13, 6, 6);
  // antenna
  ctx.strokeStyle = '#d6d9f5'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + 4, y - 24); ctx.lineTo(x + 8, y - 36); ctx.stroke();
  ctx.fillStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(x + 8, y - 38, 4, 0, 7); ctx.fill();
  // satchel
  ctx.fillStyle = '#7a5600'; rr(ctx, x - 26, y - 6, 12, 14, 3); ctx.fill();
  if (sh) {
    const a = 0.35 + 0.15 * Math.sin(t * 0.3);
    ctx.strokeStyle = `rgba(95,242,255,${a + 0.3})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y - 2, 40, 0, 7); ctx.stroke();
    ctx.fillStyle = `rgba(95,242,255,${a * 0.35})`; ctx.fill();
  }
  ctx.restore();
}

function drawHUD(ctx, g, opts) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,6,20,0.65)'; rr(ctx, 14, 12, W - 28, 52, 14); ctx.fill();
  ctx.font = 'bold 22px Inter, Arial, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffd24a';
  ctx.fillText(`${g.score}`, 34, 46);
  ctx.font = '13px Inter, Arial, sans-serif'; ctx.fillStyle = '#a9a3d6'; ctx.fillText('SCORE', 34, 26 + 0);
  // lives as shields
  for (let i = 0; i < 3; i++) {
    const x = 170 + i * 30, y = 38; ctx.fillStyle = i < g.lives ? '#5ff2ff' : 'rgba(255,255,255,0.15)';
    ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x + 10, y - 7); ctx.lineTo(x + 8, y + 6); ctx.lineTo(x, y + 12); ctx.lineTo(x - 8, y + 6); ctx.lineTo(x - 10, y - 7); ctx.closePath(); ctx.fill();
  }
  // timer to next block
  const left = Math.max(0, RUN_TICKS - g.tick), sec = Math.ceil(left / TPS);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 22px Inter, Arial, sans-serif';
  ctx.fillText(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, W / 2, 46);
  ctx.font = '13px Inter, Arial, sans-serif'; ctx.fillStyle = '#a9a3d6'; ctx.fillText('NEXT BLOCK IN', W / 2, 26);
  // shield bar
  if (g.shield > 0) {
    ctx.fillStyle = 'rgba(95,242,255,0.2)'; rr(ctx, W / 2 - 80, 70, 160, 8, 4); ctx.fill();
    ctx.fillStyle = '#5ff2ff'; rr(ctx, W / 2 - 80, 70, 160 * g.shield / SHIELD_TICKS, 8, 4); ctx.fill();
  }
  ctx.textAlign = 'right'; ctx.fillStyle = '#a9a3d6'; ctx.font = '13px Inter, Arial, sans-serif';
  ctx.fillText(opts.label || 'PRACTICE', W - 34, 26);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 16px Inter, Arial, sans-serif';
  ctx.fillText(opts.height ? `block #${opts.height}` : 'random seed', W - 34, 48);
  ctx.restore();
}
