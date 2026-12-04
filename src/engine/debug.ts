import type { Game } from './core';
import type { Renderer } from './renderer';

/** Outils de mise au point : F3 affiche les stats, F4 les zones de collision. */
export class Debug {
  stats = false;
  colliders = false;
  extra: Record<string, string | number> = {};

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.stats = !this.stats;
      } else if (e.code === 'F4') {
        e.preventDefault();
        this.colliders = !this.colliders;
      }
    });
  }

  draw(r: Renderer, game: Game): void {
    if (!this.stats) return;
    const lines = [
      `${game.stats.fps.toFixed(0)} i/s · pas ${game.stats.updateMs.toFixed(2)} ms · rendu ${game.stats.renderMs.toFixed(2)} ms`,
      ...Object.entries(this.extra).map(([k, v]) => `${k} : ${v}`),
    ];
    r.ctx.save();
    r.ctx.fillStyle = 'rgba(0,0,0,0.6)';
    r.ctx.fillRect(6, r.height - 8 - lines.length * 16, 330, lines.length * 16 + 4);
    r.ctx.restore();
    lines.forEach((l, i) =>
      r.text(l, 12, r.height - 10 - (lines.length - 1 - i) * 16, { size: 12, color: '#9fffa8', weight: '600' }),
    );
  }
}
