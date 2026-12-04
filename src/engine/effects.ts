import type { Rng } from './random';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  drag: number;
  shape: 'circle' | 'square' | 'streak';
  gravity: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

export interface BurstOptions {
  count: number;
  color: string | readonly string[];
  speed?: number;
  /** Direction centrale en radians (par défaut : toutes directions). */
  angle?: number;
  /** Ouverture du cône en radians (2π par défaut). */
  spread?: number;
  life?: number;
  size?: number;
  drag?: number;
  shape?: Particle['shape'];
  gravity?: number;
}

/** Particules, anneaux de choc et textes flottants. Le nombre de particules est plafonné. */
export class Effects {
  private particles: Particle[] = [];
  private texts: FloatText[] = [];
  private rings: Ring[] = [];

  constructor(
    private rng: Rng,
    private maxParticles = 1500,
  ) {}

  get particleCount(): number {
    return this.particles.length;
  }

  burst(x: number, y: number, o: BurstOptions): void {
    const spread = o.spread ?? Math.PI * 2;
    const base = o.angle ?? 0;
    const colors = typeof o.color === 'string' ? [o.color] : o.color;
    for (let i = 0; i < o.count; i++) {
      if (this.particles.length >= this.maxParticles) return;
      const a = o.angle === undefined ? this.rng.range(0, Math.PI * 2) : base + this.rng.range(-spread / 2, spread / 2);
      const sp = (o.speed ?? 160) * this.rng.range(0.4, 1.1);
      const life = (o.life ?? 0.45) * this.rng.range(0.6, 1.2);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        maxLife: life,
        size: (o.size ?? 3) * this.rng.range(0.6, 1.3),
        color: this.rng.pick(colors),
        drag: o.drag ?? 3,
        shape: o.shape ?? 'square',
        gravity: o.gravity ?? 0,
      });
    }
  }

  ring(x: number, y: number, r0: number, r1: number, color: string, life = 0.3, width = 3): void {
    this.rings.push({ x, y, r0, r1, life, maxLife: life, color, width });
  }

  text(x: number, y: number, text: string, color = '#fff', size = 16, life = 0.8): void {
    this.texts.push({ x, y, text, color, life, maxLife: life, size });
  }

  update(dt: number): void {
    const ps = this.particles;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]!;
      p.life -= dt;
      if (p.life <= 0) continue;
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ps[w++] = p;
    }
    ps.length = w;
    this.texts = this.texts.filter((t) => ((t.life -= dt), (t.y -= 38 * dt), t.life > 0));
    this.rings = this.rings.filter((r) => ((r.life -= dt), r.life > 0));
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const r of this.rings) {
      const t = 1 - r.life / r.maxLife;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - t * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * (1 - (1 - t) * (1 - t)), 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of this.particles) {
      const a = p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.fillStyle = p.color;
      const s = p.size * (0.4 + 0.6 * a);
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'streak') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, s * 0.7);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else {
        ctx.fillRect(p.x - s, p.y - s, s * 2, s * 2);
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const a = t.life / t.maxLife;
      const pop = a > 0.85 ? 1 + (a - 0.85) * 4 : 1;
      ctx.globalAlpha = Math.min(1, a * 2);
      ctx.font = `800 ${t.size * pop}px system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  clear(): void {
    this.particles.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
  }
}
