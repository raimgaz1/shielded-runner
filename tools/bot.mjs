// Demo bot used for tests and for rendering the demo video.
// It plays through the real engine and records the same input log a human would.
import { newGame, step, INPUT_STEP, PLAYER_X, FX, T } from '../src/engine.js';
export function playBot(seed, { skill = 1, onTick } = {}) {
  const g = newGame(seed); const moves = [];
  while (!g.over) {
    let m = 0;
    if (g.tick % INPUT_STEP === 0) {
      const score = lane => {
        let s = 0;
        for (const o of g.objects) {
          if (o.hit || o.lane !== lane) continue;
          const dx = o.x - PLAYER_X; if (dx < -30 * FX || dx > 520 * FX) continue;
          const w = 1 - dx / (560 * FX);
          if (o.type === T.TRACKER && g.shield <= 40) s -= 100 * w * skill;
          else if (o.type === T.TRACKER) s += 6 * w;
          else if (o.type === T.COIN) s += 8 * w; else if (o.type === T.SHIELD) s += 40 * w; else s += 25 * w;
        }
        return s - Math.abs(lane - g.lane) * 2;
      };
      const best = [0, 1, 2].sort((a, b) => score(b) - score(a))[0];
      if (best !== g.lane && score(best) > score(g.lane) + 3) m = best > g.lane ? 1 : -1;
      if (m) moves.push({ t: g.tick, d: m });
    }
    step(g, m); if (onTick) onTick(g);
  }
  return { g, moves };
}
