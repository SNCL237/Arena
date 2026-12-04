/**
 * Hasard reproductible (mulberry32). Une même graine donne toujours la même suite,
 * ce qui permet de rejouer une situation pour corriger un défaut.
 */
export class Rng {
  private state: number;
  readonly seed: number;

  constructor(seed: number = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0) {
    this.seed = seed >>> 0;
    this.state = this.seed;
  }

  /** Nombre dans [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Nombre dans [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Entier dans [min, max] inclus. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick : liste vide');
    return items[Math.floor(this.next() * items.length)] as T;
  }

  /** Nouveau générateur indépendant, dérivé de celui-ci. */
  fork(): Rng {
    return new Rng((this.next() * 4294967296) >>> 0);
  }
}
