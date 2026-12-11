/**
 * Spritesheets : chargement d'une planche (PNG + métadonnées JSON) et lecture d'animations.
 * Générique : aucune règle de jeu. Les clés d'animation viennent du fichier JSON.
 */

export type Dir8 = 'down' | 'down_left' | 'left' | 'up_left' | 'up' | 'up_right' | 'right' | 'down_right';

export interface SpriteAnim {
  key: string;
  anim: string;
  direction: Dir8 | null;
  layer: 'full' | 'lower' | 'upper';
  frames: number;
  fps: number;
  loop: boolean;
  /** Après la dernière image, reprendre ici (charge, victoire). */
  loopFrom?: number;
  /** Couches « jambes » : décalage vertical du buste pour chaque image. */
  upperOffsetY?: number[];
  /** Rectangle source [x, y, l, h] de chaque image. */
  rects: [number, number, number, number][];
}

export interface SpriteSheetMeta {
  frameWidth: number;
  frameHeight: number;
  anchor: { x: number; y: number };
  sheets: Record<string, string>;
  animations: Record<string, SpriteAnim>;
}

export class SpriteSheet {
  constructor(
    readonly meta: SpriteSheetMeta,
    readonly image: CanvasImageSource,
  ) {}

  has(key: string): boolean {
    return key in this.meta.animations;
  }

  anim(key: string): SpriteAnim {
    const a = this.meta.animations[key];
    if (!a) throw new Error(`Animation inconnue : ${key}`);
    return a;
  }
}

export async function loadJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fichier introuvable : ${url} (${res.status})`);
  return (await res.json()) as T;
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Image introuvable : ${url}`));
    img.src = url;
  });
}

/**
 * Charge une planche décrite par un JSON : `variant` choisit l'image dans `meta.sheets`
 * (par exemple la couleur). Les chemins des images sont relatifs au dossier du JSON.
 */
export async function loadSpriteSheet(metaUrl: string, variant: string, meta?: SpriteSheetMeta): Promise<SpriteSheet> {
  const m = meta ?? (await loadJson<SpriteSheetMeta>(metaUrl));
  const file = m.sheets[variant];
  if (!file) throw new Error(`Variante inconnue : ${variant}`);
  const base = metaUrl.slice(0, metaUrl.lastIndexOf('/') + 1);
  return new SpriteSheet(m, await loadImage(base + file));
}

/**
 * Planches d'un même JSON (une par variante, par exemple une couleur), chargées à la demande
 * et gardées en mémoire : on ne télécharge que ce qui est affiché ou joué.
 */
export class SpriteLibrary {
  private sheets = new Map<string, SpriteSheet>();
  private pending = new Map<string, Promise<SpriteSheet>>();

  constructor(
    readonly metaUrl: string,
    readonly meta: SpriteSheetMeta,
  ) {}

  /** Planche prête, ou null (le chargement est alors lancé en arrière-plan). */
  get(variant: string): SpriteSheet | null {
    const s = this.sheets.get(variant);
    if (!s) void this.load(variant).catch(() => undefined);
    return s ?? null;
  }

  load(variant: string): Promise<SpriteSheet> {
    const ready = this.sheets.get(variant);
    if (ready) return Promise.resolve(ready);
    let p = this.pending.get(variant);
    if (!p) {
      p = loadSpriteSheet(this.metaUrl, variant, this.meta).then(
        (s) => {
          this.sheets.set(variant, s);
          this.pending.delete(variant);
          return s;
        },
        (err: unknown) => {
          this.pending.delete(variant);
          throw err;
        },
      );
      this.pending.set(variant, p);
    }
    return p;
  }

  loadAll(variants: readonly string[]): Promise<SpriteSheet[]> {
    return Promise.all(variants.map((v) => this.load(v)));
  }

  /** Variantes déjà chargées (débogage). */
  get loaded(): string[] {
    return [...this.sheets.keys()];
  }
}

const DIR_ORDER: Dir8[] = ['right', 'down_right', 'down', 'down_left', 'left', 'up_left', 'up', 'up_right'];

/** Direction à 8 sens la plus proche d'un vecteur à l'écran ; `fallback` si le vecteur est nul. */
export function dir8(dx: number, dy: number, fallback: Dir8 = 'down'): Dir8 {
  if (dx === 0 && dy === 0) return fallback;
  const i = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
  return DIR_ORDER[i]!;
}

/** Lecteur d'une animation : avance dans le temps, dessine l'image courante au point d'ancrage. */
export class SpriteAnimator {
  current: SpriteAnim | null = null;
  frame = 0;
  finished = false;
  speed = 1;
  private t = 0;

  constructor(public sheet: SpriteSheet) {}

  get key(): string | null {
    return this.current?.key ?? null;
  }

  /** Lance une animation ; ne la redémarre pas si elle joue déjà (sauf `restart`). */
  play(key: string, restart = false): void {
    if (!restart && this.current?.key === key) return;
    const keepFrame = this.current && !restart ? this.current : null;
    const next = this.sheet.anim(key);
    // Même famille, autre direction (walk_left → walk_up) : on garde la phase pour ne pas saccader.
    const sameFamily = keepFrame !== null && keepFrame.anim === next.anim;
    this.current = next;
    if (!sameFamily) {
      this.frame = 0;
      this.t = 0;
      this.finished = false;
    } else {
      this.frame = Math.min(this.frame, next.frames - 1);
    }
  }

  /** Reprend la phase d'un autre lecteur (ex. passer de walk à legs_walk sans casser la foulée). */
  syncFrom(other: SpriteAnimator): void {
    if (!this.current || !other.current) return;
    this.frame = Math.min(this.current.frames - 1, Math.floor((other.frame / other.current.frames) * this.current.frames));
  }

  update(dt: number): void {
    const a = this.current;
    if (!a || this.finished) return;
    this.t += dt * this.speed;
    const step = 1 / a.fps;
    while (this.t >= step) {
      this.t -= step;
      if (this.frame < a.frames - 1) this.frame++;
      else if (a.loop) this.frame = 0;
      else if (a.loopFrom !== undefined) this.frame = a.loopFrom;
      else {
        this.finished = true;
        this.t = 0;
        break;
      }
    }
  }

  get upperOffsetY(): number {
    return this.current?.upperOffsetY?.[this.frame] ?? 0;
  }

  draw(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1, offsetY = 0): void {
    const a = this.current;
    if (!a) return;
    const [sx, sy, w, h] = a.rects[this.frame]!;
    const { anchor } = this.sheet.meta;
    ctx.drawImage(this.sheet.image, sx, sy, w, h, x - anchor.x * scale, y - (anchor.y - offsetY) * scale, w * scale, h * scale);
  }
}
