import { clamp } from './math';

export interface Circle {
  x: number;
  y: number;
  r: number;
}

/** Rectangle : (x, y) est le coin haut-gauche. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SweepHit {
  /** Fraction du déplacement parcourue avant l'impact, entre 0 et 1. */
  t: number;
  /** Position du centre du cercle à l'impact. */
  x: number;
  y: number;
  /** Normale unitaire de la surface touchée. */
  nx: number;
  ny: number;
}

export const circleCircle = (a: Circle, b: Circle): boolean => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const rr = a.r + b.r;
  return dx * dx + dy * dy < rr * rr;
};

export const rectRect = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export const circleRect = (c: Circle, r: Rect): boolean => {
  const px = clamp(c.x, r.x, r.x + r.w);
  const py = clamp(c.y, r.y, r.y + r.h);
  const dx = c.x - px;
  const dy = c.y - py;
  return dx * dx + dy * dy < c.r * c.r;
};

/**
 * Pousse le cercle hors du rectangle s'il le pénètre (modifie `c`).
 * Renvoie true s'il y a eu correction.
 */
export function pushCircleOutOfRect(c: Circle, r: Rect): boolean {
  const px = clamp(c.x, r.x, r.x + r.w);
  const py = clamp(c.y, r.y, r.y + r.h);
  let dx = c.x - px;
  let dy = c.y - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= c.r * c.r) return false;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const push = c.r - d;
    c.x += (dx / d) * push;
    c.y += (dy / d) * push;
    return true;
  }
  // Centre à l'intérieur du rectangle : sortie par le côté le plus proche.
  const left = c.x - r.x;
  const right = r.x + r.w - c.x;
  const top = c.y - r.y;
  const bottom = r.y + r.h - c.y;
  const m = Math.min(left, right, top, bottom);
  dx = 0;
  dy = 0;
  if (m === left) dx = -(left + c.r);
  else if (m === right) dx = right + c.r;
  else if (m === top) dy = -(top + c.r);
  else dy = bottom + c.r;
  c.x += dx;
  c.y += dy;
  return true;
}

/** Segment (x0,y0)→(x1,y1) contre un cercle : fraction t de la première entrée, ou null. */
export function segmentVsCircle(x0: number, y0: number, x1: number, y1: number, c: Circle): SweepHit | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const fx = x0 - c.x;
  const fy = y0 - c.y;
  const a = dx * dx + dy * dy;
  const cc = fx * fx + fy * fy - c.r * c.r;
  if (cc <= 0) {
    // Départ déjà à l'intérieur.
    const d = Math.hypot(fx, fy) || 1;
    return { t: 0, x: x0, y: y0, nx: fx / d, ny: fy / d };
  }
  if (a < 1e-12) return null;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * cc;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t < 0 || t > 1) return null;
  const x = x0 + dx * t;
  const y = y0 + dy * t;
  const nx = (x - c.x) / c.r;
  const ny = (y - c.y) / c.r;
  return { t, x, y, nx, ny };
}

/**
 * Balayage d'un cercle de rayon `radius` le long du segment contre un rectangle.
 * Évite qu'une balle rapide traverse un mur fin.
 */
export function sweepCircleVsRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  r: Rect,
): SweepHit | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const minX = r.x - radius;
  const maxX = r.x + r.w + radius;
  const minY = r.y - radius;
  const maxY = r.y + r.h + radius;

  // Départ dans le rectangle élargi : impact immédiat si on touche réellement le rectangle.
  if (x0 > minX && x0 < maxX && y0 > minY && y0 < maxY) {
    if (circleRect({ x: x0, y: y0, r: radius }, r)) {
      const px = clamp(x0, r.x, r.x + r.w);
      const py = clamp(y0, r.y, r.y + r.h);
      let nx = x0 - px;
      let ny = y0 - py;
      const d = Math.hypot(nx, ny);
      if (d > 1e-9) {
        nx /= d;
        ny /= d;
      } else {
        const l = x0 - r.x;
        const rr = r.x + r.w - x0;
        const tt = y0 - r.y;
        const bb = r.y + r.h - y0;
        const m = Math.min(l, rr, tt, bb);
        nx = m === l ? -1 : m === rr ? 1 : 0;
        ny = m === tt ? -1 : m === bb ? 1 : 0;
      }
      return { t: 0, x: x0, y: y0, nx, ny };
    }
  }

  // Test des plaques (slab) sur le rectangle élargi.
  let tEnter = -Infinity;
  let tExit = Infinity;
  let nx = 0;
  let ny = 0;
  if (Math.abs(dx) < 1e-12) {
    if (x0 <= minX || x0 >= maxX) return null;
  } else {
    let t1 = (minX - x0) / dx;
    let t2 = (maxX - x0) / dx;
    let n = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      n = 1;
    }
    if (t1 > tEnter) {
      tEnter = t1;
      nx = n;
      ny = 0;
    }
    tExit = Math.min(tExit, t2);
  }
  if (Math.abs(dy) < 1e-12) {
    if (y0 <= minY || y0 >= maxY) return null;
  } else {
    let t1 = (minY - y0) / dy;
    let t2 = (maxY - y0) / dy;
    let n = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      n = 1;
    }
    if (t1 > tEnter) {
      tEnter = t1;
      nx = 0;
      ny = n;
    }
    tExit = Math.min(tExit, t2);
  }
  if (tEnter > tExit || tEnter < 0 || tEnter > 1) return null;

  const hx = x0 + dx * tEnter;
  const hy = y0 + dy * tEnter;

  // Zone des coins : l'impact doit se faire sur un cercle de coin, pas sur le carré élargi.
  const inX = hx >= r.x && hx <= r.x + r.w;
  const inY = hy >= r.y && hy <= r.y + r.h;
  if (!inX && !inY) {
    const cx = hx < r.x ? r.x : r.x + r.w;
    const cy = hy < r.y ? r.y : r.y + r.h;
    return segmentVsCircle(x0, y0, x1, y1, { x: cx, y: cy, r: radius });
  }
  return { t: tEnter, x: hx, y: hy, nx, ny };
}

/** Grille de recherche rapide : on la reconstruit à chaque pas, puis on l'interroge. */
export class SpatialGrid<T> {
  private cells = new Map<number, T[]>();
  private stamp = new Map<T, number>();
  private queryId = 0;

  constructor(readonly cellSize = 64) {}

  clear(): void {
    this.cells.clear();
  }

  private key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  insert(item: T, x: number, y: number, r: number): void {
    const s = this.cellSize;
    const x0 = Math.floor((x - r) / s);
    const x1 = Math.floor((x + r) / s);
    const y0 = Math.floor((y - r) / s);
    const y1 = Math.floor((y + r) / s);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const k = this.key(cx, cy);
        let list = this.cells.get(k);
        if (!list) {
          list = [];
          this.cells.set(k, list);
        }
        list.push(item);
      }
    }
  }

  /** Candidats proches de la zone (sans doublon). À affiner avec un vrai test de collision. */
  query(x: number, y: number, r: number, out: T[] = []): T[] {
    const s = this.cellSize;
    const id = ++this.queryId;
    const x0 = Math.floor((x - r) / s);
    const x1 = Math.floor((x + r) / s);
    const y0 = Math.floor((y - r) / s);
    const y1 = Math.floor((y + r) / s);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const list = this.cells.get(this.key(cx, cy));
        if (!list) continue;
        for (const item of list) {
          if (this.stamp.get(item) === id) continue;
          this.stamp.set(item, id);
          out.push(item);
        }
      }
    }
    return out;
  }
}
