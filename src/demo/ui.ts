/**
 * Habillage des écrans d'ARENA (docs/UI-GUIDELINES.md) : couleurs, polices, illustrations,
 * titres façon logo, badges de touche, barre d'aide, onglets des options, fondus.
 */
import '@fontsource/titan-one/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import {
  ButtonList,
  type ButtonState,
  DEFAULT_THEME,
  type Game,
  type Input,
  type ListLayout,
  type Rect,
  type Renderer,
  type UiInput,
  type UiItem,
  type UiTheme,
  inRect,
} from '../engine';
import type { Shape } from './config';
import type { Action } from './ctx';

export const VERSION = 'v0.2 — étape 1';

// ───────────────────────────── Couleurs et polices ─────────────────────────────

export const BRAND = {
  yellow: '#ffd31a',
  orange: '#ff9a1a',
  red: '#e8361e',
  outline: '#6b2e14',
  outlineDark: '#3a1708',
  extrude: '#a8240f',
  line: 'rgba(255,211,26,0.35)',
  disabled: '#4a5068',
  keycap: '#eef1fb',
} as const;

export const UI_FONT = '"Nunito", system-ui, "Segoe UI", sans-serif';
export const DISPLAY_FONT = '"Titan One", "Nunito", sans-serif';

/** Police d'interface : `font(800, 30)`. Titan One n'a qu'une graisse. */
export const font = (weight: number, size: number): string => `${weight} ${size}px ${UI_FONT}`;
export const displayFont = (size: number): string => `400 ${size}px ${DISPLAY_FONT}`;

export const THEME: UiTheme = {
  ...DEFAULT_THEME,
  accent: BRAND.yellow,
  accent2: BRAND.orange,
  font: UI_FONT,
  displayFont: DISPLAY_FONT,
  button: drawArenaButton,
};

/** Attend les polices (au plus `timeout` ms) pour que les mesures de texte soient justes. */
export async function loadFonts(timeout = 3000): Promise<void> {
  const fonts = document.fonts;
  if (!fonts) return;
  const wanted = [displayFont(40), font(600, 30), font(700, 30), font(800, 30), font(900, 30)];
  await Promise.race([Promise.all(wanted.map((f) => fonts.load(f, 'ARENA é’'))), new Promise((res) => setTimeout(res, timeout))]);
}

// ───────────────────────────── Entrées ─────────────────────────────

/** Traduit les touches en intentions de menu (les deux dispositions de déplacement marchent). */
export function readUi(input: Input<Action>): UiInput {
  const k = (...codes: string[]): boolean => codes.some((c) => input.rawPressed(c));
  return {
    up: k('ArrowUp', 'KeyW'),
    down: k('ArrowDown', 'KeyS'),
    left: k('ArrowLeft', 'KeyA'),
    right: k('ArrowRight', 'KeyD'),
    confirm: k('Enter', 'NumpadEnter', 'Space'),
    back: k('Escape', 'Backspace'),
    pointer: input.pointer,
  };
}

/** Changement d'écran avec fondu au noir (sortie 0,16 s, entrée 0,22 s). */
export class Nav {
  private alpha = 0;
  private phase: 'idle' | 'out' | 'in' = 'idle';
  private target: { scene: string; data?: unknown } | null = null;

  constructor(private game: Game) {
    game.onFrame((dt) => this.step(dt));
    game.onPostRender((r) => this.draw(r));
  }

  get busy(): boolean {
    return this.phase === 'out';
  }

  go(scene: string, data?: unknown): void {
    if (this.phase === 'out') return;
    this.target = { scene, data };
    this.phase = 'out';
  }

  /** Changement immédiat, sans fondu (onglets des options). */
  swap(scene: string, data?: unknown): void {
    if (this.phase === 'out') return;
    this.game.switchTo(scene, data);
  }

  private step(dt: number): void {
    if (this.phase === 'out') {
      this.alpha = Math.min(1, this.alpha + dt / 0.16);
      if (this.alpha >= 1 && this.target) {
        this.game.switchTo(this.target.scene, this.target.data);
        this.target = null;
        this.phase = 'in';
      }
    } else if (this.phase === 'in') {
      this.alpha = Math.max(0, this.alpha - dt / 0.22);
      if (this.alpha <= 0) this.phase = 'idle';
    }
  }

  private draw(r: Renderer): void {
    if (this.alpha <= 0) return;
    r.ctx.fillStyle = `rgba(4,5,9,${this.alpha})`;
    r.ctx.fillRect(0, 0, r.width, r.height);
  }
}

// ───────────────────────────── Illustrations ─────────────────────────────

export interface Art {
  logo: HTMLImageElement | null;
  /** Illustration de l'équipe (démarrage, options, fin). */
  team: HTMLImageElement | null;
  /** Illustration du Commando seul (menu principal). */
  solo: HTMLImageElement | null;
}

export const ART: Art = { logo: null, team: null, solo: null };

/** Charge les illustrations ; chaque image s'affiche dès qu'elle arrive (une absence n'est pas bloquante). */
export function loadArt(): Promise<void> {
  const one = (key: keyof Art, url: string): Promise<void> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        ART[key] = img;
        resolve();
      };
      img.onerror = () => resolve();
      img.src = url;
    });
  return Promise.all([
    one('logo', 'assets/ui/logo.webp'),
    one('team', 'assets/ui/illustration-equipe.webp'),
    one('solo', 'assets/ui/illustration-commando.webp'),
  ]).then(() => undefined);
}

const blurCache = new Map<HTMLImageElement, HTMLCanvasElement>();

/** Image qui couvre tout l'écran (recadrée au centre), éventuellement floutée. */
export function drawCover(r: Renderer, img: HTMLImageElement | null, opts: { blur?: number; alpha?: number } = {}): void {
  if (!img) return;
  const { ctx } = r;
  let src: CanvasImageSource = img;
  if (opts.blur) {
    let c = blurCache.get(img);
    if (!c) {
      c = document.createElement('canvas');
      c.width = r.width;
      c.height = r.height;
      const g = c.getContext('2d')!;
      g.filter = `blur(${opts.blur}px)`;
      coverInto(g, img, r.width, r.height, 1.06);
      blurCache.set(img, c);
    }
    src = c;
  }
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  if (src === img) coverInto(ctx, img, r.width, r.height, 1);
  else ctx.drawImage(src, 0, 0);
  ctx.restore();
}

function coverInto(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number, extra: number): void {
  const k = Math.max(w / img.width, h / img.height) * extra;
  const iw = img.width * k;
  const ih = img.height * k;
  ctx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
}

export function dim(r: Renderer, a: number, rect?: Rect): void {
  r.ctx.fillStyle = `rgba(6,8,13,${a})`;
  if (rect) r.ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  else r.ctx.fillRect(0, 0, r.width, r.height);
}

export function vignette(r: Renderer, strength = 0.85): void {
  const { ctx } = r;
  const g = ctx.createRadialGradient(r.width / 2, r.height / 2, r.height * 0.35, r.width / 2, r.height / 2, r.width * 0.62);
  g.addColorStop(0, 'rgba(6,8,13,0)');
  g.addColorStop(1, `rgba(6,8,13,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, r.width, r.height);
}

/** Dégradé sombre : 'right' (assombrit la droite), 'top', 'bottom'. */
export function shade(r: Renderer, side: 'right' | 'top' | 'bottom', a: number, from = 0.4): void {
  const { ctx } = r;
  const g =
    side === 'right' ? ctx.createLinearGradient(0, 0, r.width, 0) : side === 'top' ? ctx.createLinearGradient(0, r.height, 0, 0) : ctx.createLinearGradient(0, 0, 0, r.height);
  g.addColorStop(from, 'rgba(6,8,13,0)');
  g.addColorStop(1, `rgba(6,8,13,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, r.width, r.height);
}

/** Braises qui montent (décor des menus). */
export function embers(r: Renderer, time: number, n = 46, area: Rect = { x: 0, y: 0, w: r.width, h: r.height }): void {
  const { ctx } = r;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const seed = i * 97.13;
    const speed = 24 + (i % 7) * 8;
    const y = area.y + area.h + 20 - ((time * speed + seed * 7) % (area.h + 40));
    const x = area.x + ((seed * 13.7) % area.w) + Math.sin(time * 0.8 + i) * 18;
    const a = 0.25 + 0.3 * Math.sin(time * 2 + i);
    ctx.fillStyle = i % 3 === 0 ? `rgba(255,211,26,${a})` : i % 3 === 1 ? `rgba(255,170,80,${a})` : `rgba(255,90,60,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Logo ARENA (image) : `w` = largeur, `y` = haut. Renvoie la hauteur dessinée. */
export function drawLogo(r: Renderer, cx: number, y: number, w: number, alpha = 1, scale = 1): number {
  const img = ART.logo;
  if (!img) return w * 0.385;
  const h = (w * img.height) / img.width;
  const { ctx } = r;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, y + h / 2);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
  return h;
}

export function drawVersion(r: Renderer): void {
  r.text(VERSION, 64, r.height - 48, { size: 20, color: THEME.dim, weight: '700', font: UI_FONT });
}

// ───────────────────────────── Formes et textes ─────────────────────────────

export function diamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, rad: number, fill: string | null, stroke?: string, lw = 2): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - rad);
  ctx.lineTo(cx + rad, cy);
  ctx.lineTo(cx, cy + rad);
  ctx.lineTo(cx - rad, cy);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

interface TextOpts {
  size: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  alpha?: number;
  /** Espacement entre les lettres (px). */
  spacing?: number;
  display?: boolean;
}

/** Texte d'interface (Nunito par défaut, Titan One avec `display`). */
export function label(r: Renderer, str: string, x: number, y: number, o: TextOpts): void {
  const { ctx } = r;
  ctx.save();
  ctx.font = o.display ? displayFont(o.size) : font(o.weight ?? 800, o.size);
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = o.alpha ?? 1;
  if (o.spacing) ctx.letterSpacing = `${o.spacing}px`;
  ctx.fillStyle = o.color ?? THEME.text;
  ctx.fillText(str, x, y);
  ctx.restore();
}

export function measure(r: Renderer, str: string, size: number, weight = 800, spacing = 0, display = false): number {
  const { ctx } = r;
  ctx.save();
  ctx.font = display ? displayFont(size) : font(weight, size);
  if (spacing) ctx.letterSpacing = `${spacing}px`;
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}

/** Titre façon logo : double contour, relief, dégradé jaune → rouge. `y` = ligne de base. */
export function drawTitle(r: Renderer, text: string, x: number, y: number, size: number, align: CanvasTextAlign = 'left', alpha = 1): void {
  const { ctx } = r;
  const ex = size * 0.06;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = displayFont(size);
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  // Contour extérieur (avec le relief)
  ctx.strokeStyle = BRAND.outlineDark;
  ctx.fillStyle = BRAND.outlineDark;
  ctx.lineWidth = size * 0.22;
  ctx.strokeText(text, x, y + ex);
  // Relief
  ctx.lineWidth = size * 0.12;
  ctx.strokeStyle = BRAND.outline;
  ctx.strokeText(text, x, y + ex);
  ctx.fillStyle = BRAND.extrude;
  ctx.fillText(text, x, y + ex);
  // Face
  ctx.strokeText(text, x, y);
  const g = ctx.createLinearGradient(0, y - size * 0.78, 0, y + size * 0.05);
  g.addColorStop(0, '#ffe14a');
  g.addColorStop(0.45, '#ffb21f');
  g.addColorStop(0.7, '#ff6a1a');
  g.addColorStop(1, BRAND.red);
  ctx.fillStyle = g;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Titre de section encadré de filets terminés par un losange. */
export function drawOrnament(r: Renderer, cx: number, cy: number, text: string, size = 26, length = 220): void {
  const half = measure(r, text, size, 900, 3) / 2 + 28;
  const { ctx } = r;
  ctx.save();
  ctx.strokeStyle = BRAND.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - half - length, cy);
  ctx.lineTo(cx - half, cy);
  ctx.moveTo(cx + half, cy);
  ctx.lineTo(cx + half + length, cy);
  ctx.stroke();
  diamond(ctx, cx - half - length, cy, 6, BRAND.yellow);
  diamond(ctx, cx + half + length, cy, 6, BRAND.yellow);
  ctx.restore();
  label(r, text, cx, cy + size * 0.36, { size, weight: 900, color: BRAND.yellow, align: 'center', spacing: 3 });
}

// ───────────────────────────── Badges de touche ─────────────────────────────

export interface KeyStyle {
  h?: number;
  size?: number;
  fill?: string;
  text?: string;
  shadow?: string;
  minW?: number;
  pad?: number;
}

const ARROWS: Record<string, 'up' | 'down' | 'left' | 'right'> = { '↑': 'up', '↓': 'down', '←': 'left', '→': 'right' };

export function keyWidth(r: Renderer, key: string, s: KeyStyle = {}): number {
  const h = s.h ?? 44;
  const minW = s.minW ?? h;
  if (ARROWS[key]) return minW;
  return Math.max(minW, measure(r, key, s.size ?? 22, 900) + (s.pad ?? 28));
}

/** Badge de touche (`x`, `y` = coin haut gauche). Les flèches sont dessinées. Renvoie la largeur. */
export function drawKey(r: Renderer, x: number, y: number, key: string, s: KeyStyle = {}): number {
  const { ctx } = r;
  const h = s.h ?? 44;
  const w = keyWidth(r, key, s);
  const fg = s.text ?? '#10131c';
  ctx.save();
  ctx.fillStyle = s.shadow ?? THEME.dim;
  ctx.beginPath();
  ctx.roundRect(x, y + 4, w, h, 8);
  ctx.fill();
  ctx.fillStyle = s.fill ?? BRAND.keycap;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  const arrow = ARROWS[key];
  if (arrow) {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const a = h * 0.2;
    const pts: [number, number][] = {
      up: [[0, -a], [a, a * 0.7], [-a, a * 0.7]] as [number, number][],
      down: [[0, a], [a, -a * 0.7], [-a, -a * 0.7]] as [number, number][],
      left: [[-a, 0], [a * 0.7, -a], [a * 0.7, a]] as [number, number][],
      right: [[a, 0], [-a * 0.7, -a], [-a * 0.7, a]] as [number, number][],
    }[arrow];
    ctx.fillStyle = fg;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(cx + px, cy + py) : ctx.moveTo(cx + px, cy + py)));
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.font = font(900, s.size ?? 22);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    ctx.fillText(key, x + w / 2, y + h / 2 + 1);
  }
  ctx.restore();
  return w;
}

// ───────────────────────────── Barre d'aide ─────────────────────────────

export interface HelpItem {
  keys: string[];
  text: string;
  /** Rend l'élément cliquable (ex. « back »). */
  id?: string;
}

export interface HelpHit {
  id: string;
  rect: Rect;
}

/** Barre d'aide « [Échap] Retour ». Alignée à droite sur `right`, ou centrée sur `center`. Renvoie les zones cliquables. */
export function drawHelp(r: Renderer, y: number, items: HelpItem[], pos: { right?: number; center?: number }, pointer?: { x: number; y: number }): HelpHit[] {
  const widths = items.map((it) => it.keys.reduce((s, k) => s + keyWidth(r, k) + 8, -8) + 14 + measure(r, it.text, 24, 700));
  const total = widths.reduce((a, b) => a + b, 0) + 44 * (items.length - 1);
  let x = pos.center !== undefined ? pos.center - total / 2 : (pos.right ?? r.width - 96) - total;
  const hits: HelpHit[] = [];
  items.forEach((it, i) => {
    const rect = { x: x - 8, y: y - 8, w: widths[i]! + 16, h: 60 };
    const hover = it.id && pointer && inRect(rect, pointer.x, pointer.y);
    if (it.id) hits.push({ id: it.id, rect });
    for (const k of it.keys) x += drawKey(r, x, y, k) + 8;
    x += 6;
    label(r, it.text, x, y + 30, { size: 24, weight: 700, color: hover ? BRAND.yellow : THEME.dim });
    x += measure(r, it.text, 24, 700) + 44;
  });
  return hits;
}

export function helpClicked(hits: HelpHit[], p: { x: number; y: number; clicked: boolean }): string | null {
  if (!p.clicked) return null;
  return hits.find((h) => inRect(h.rect, p.x, p.y))?.id ?? null;
}

// ───────────────────────────── Boutons et commandes ─────────────────────────────

/** Bouton ARENA (branché sur THEME.button) : jaune en relief quand il est sélectionné. */
export function drawArenaButton(r: Renderer, rect: Rect, text: string, st: ButtonState): void {
  const { ctx } = r;
  const k = 1 - 0.04 * st.press;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const sel = st.selected && !st.disabled;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sel ? 1.03 * k : k, sel ? 1.03 * k : k);
  const b = { x: -rect.w / 2, y: -rect.h / 2, w: rect.w, h: rect.h };
  const rad = Math.min(14, rect.h / 3);
  let fg: string = THEME.text;
  if (sel) {
    ctx.fillStyle = st.danger ? '#7a1018' : BRAND.outline;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y + 6, b.w, b.h, rad);
    ctx.fill();
    ctx.fillStyle = st.danger ? THEME.danger : BRAND.yellow;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, rad);
    ctx.fill();
    fg = st.danger ? '#ffffff' : BRAND.outlineDark;
  } else {
    ctx.fillStyle = st.danger ? 'rgba(255,59,74,0.08)' : 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = st.danger ? THEME.danger : THEME.panelBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, rad);
    ctx.fill();
    ctx.stroke();
    fg = st.disabled ? BRAND.disabled : st.danger ? THEME.danger : THEME.text;
  }
  ctx.font = font(900, Math.min(30, Math.round(rect.h * 0.42)));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fg;
  ctx.fillText(text, 0, 2);
  ctx.restore();
}

/** Curseur : rail fin, partie remplie jaune, poignée blanche, crans de 10 %. */
export function drawArenaSlider(r: Renderer, x: number, cy: number, w: number, value: number, focus: boolean): void {
  const { ctx } = r;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.roundRect(x, cy - 3, w, 6, 3);
  ctx.fill();
  ctx.fillStyle = BRAND.yellow;
  ctx.beginPath();
  ctx.roundRect(x, cy - 3, Math.max(0.001, w * value), 6, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i <= 10; i++) ctx.fillRect(x + (w * i) / 10 - 1, cy + 10, 2, 6);
  const hx = x + w * value;
  if (focus) {
    ctx.fillStyle = 'rgba(255,211,26,0.3)';
    ctx.beginPath();
    ctx.roundRect(hx - 13, cy - 22, 26, 44, 8);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(hx - 5, cy - 14, 10, 28, 3);
  ctx.fill();
  ctx.restore();
}

/** Interrupteur 72 × 36 (`x` = gauche, `cy` = centre). */
export function drawArenaToggle(r: Renderer, x: number, cy: number, on: boolean): void {
  const { ctx } = r;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, cy - 18, 72, 36, 18);
  if (on) {
    ctx.fillStyle = BRAND.yellow;
    ctx.fill();
    ctx.fillStyle = BRAND.outlineDark;
    ctx.beginPath();
    ctx.arc(x + 54, cy, 13, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fill();
    ctx.strokeStyle = THEME.panelBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = THEME.dim;
    ctx.beginPath();
    ctx.arc(x + 18, cy, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Bouton principal (COMBAT) : toujours jaune en relief, même sans la sélection, pour être le plus
 * visible de l'écran ; sélectionné, il grossit et une lueur pulse autour. Texte en Titan One.
 */
export function drawPrimaryButton(r: Renderer, rect: Rect, text: string, st: ButtonState, time: number): void {
  const { ctx } = r;
  const sel = st.selected && !st.disabled;
  const k = (sel ? 1.04 + 0.012 * Math.sin(time * 5) : 1) * (1 - 0.04 * st.press);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const rad = Math.min(18, rect.h / 3);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  const b = { x: -rect.w / 2, y: -rect.h / 2, w: rect.w, h: rect.h };
  if (sel) {
    ctx.shadowColor = 'rgba(255,211,26,0.55)';
    ctx.shadowBlur = 30 + 10 * Math.sin(time * 5);
  }
  ctx.fillStyle = st.disabled ? '#3a3f52' : BRAND.outline;
  ctx.beginPath();
  ctx.roundRect(b.x, b.y + 8, b.w, b.h, rad);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = st.disabled ? BRAND.disabled : sel ? BRAND.yellow : '#e6be17';
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, rad);
  ctx.fill();
  if (sel) {
    ctx.strokeStyle = '#fff4b8';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.font = displayFont(Math.round(rect.h * 0.46));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = BRAND.outlineDark;
  ctx.fillText(text, 0, 4);
  if (sel) {
    diamond(ctx, b.x + 40, 0, 10, BRAND.outlineDark);
    diamond(ctx, b.x + b.w - 40, 0, 10, BRAND.outlineDark);
  }
  ctx.restore();
}

/** Repère de forme d'un joueur (rond, triangle, carré, losange), centré sur (x, y). */
export function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, x: number, y: number, size: number, fill: string, stroke?: string, lw = 1.5): void {
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(x, y, size, 0, Math.PI * 2);
  else if (shape === 'triangle') {
    ctx.moveTo(x, y - size * 1.1);
    ctx.lineTo(x + size * 1.1, y + size * 0.9);
    ctx.lineTo(x - size * 1.1, y + size * 0.9);
    ctx.closePath();
  } else if (shape === 'square') ctx.rect(x - size * 0.9, y - size * 0.9, size * 1.8, size * 1.8);
  else {
    ctx.moveTo(x, y - size * 1.25);
    ctx.lineTo(x + size * 1.25, y);
    ctx.lineTo(x, y + size * 1.25);
    ctx.lineTo(x - size * 1.25, y);
    ctx.closePath();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

const CHOICE = { h: 52, size: 26, pad: 24, gap: 10 };

/** Largeur totale d'un sélecteur. */
export function choiceWidth(r: Renderer, options: readonly string[]): number {
  return options.reduce((s, o) => s + measure(r, o, CHOICE.size, 900) + 2 * CHOICE.pad, 0) + CHOICE.gap * (options.length - 1);
}

/**
 * Sélecteur à pastilles (« 2  3  4 », niveaux…), dans le style des onglets : la valeur choisie
 * est une pastille jaune, les autres sont discrètes ; sur la ligne sélectionnée, la pastille
 * choisie prend le relief des boutons. `x` = bord gauche, `cy` = centre. Renvoie les zones cliquables.
 */
export function drawArenaChoice(
  r: Renderer,
  x: number,
  cy: number,
  options: readonly string[],
  index: number,
  focus: boolean,
  disabled = false,
  pointer?: { x: number; y: number },
): Rect[] {
  const { ctx } = r;
  const rects: Rect[] = [];
  ctx.save();
  options.forEach((o, i) => {
    const w = measure(r, o, CHOICE.size, 900) + 2 * CHOICE.pad;
    const rect = { x, y: cy - CHOICE.h / 2, w, h: CHOICE.h };
    rects.push(rect);
    const on = i === index;
    const hover = !disabled && !on && pointer !== undefined && inRect(rect, pointer.x, pointer.y);
    let fg: string = disabled ? BRAND.disabled : hover ? THEME.text : THEME.dim;
    if (on && !disabled) {
      if (focus) {
        ctx.fillStyle = BRAND.outline;
        ctx.beginPath();
        ctx.roundRect(rect.x, rect.y + 5, rect.w, rect.h, 10);
        ctx.fill();
      }
      ctx.fillStyle = BRAND.yellow;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10);
      ctx.fill();
      fg = BRAND.outlineDark;
    } else {
      ctx.fillStyle = on ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.05)';
      ctx.strokeStyle = THEME.panelBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 10);
      ctx.fill();
      ctx.stroke();
    }
    label(r, o, rect.x + w / 2, cy + CHOICE.size * 0.36, { size: CHOICE.size, weight: 900, align: 'center', color: fg });
    x += w + CHOICE.gap;
  });
  ctx.restore();
  return rects;
}

/** Coupe un texte en lignes qui tiennent dans `maxW` (police déjà réglée sur le contexte). */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(' ');
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) {
      out.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

/** Fond de ligne sélectionnée : dégradé jaune, trait à gauche, losange. */
export function drawRowFocus(r: Renderer, rect: Rect): void {
  const { ctx } = r;
  const g = ctx.createLinearGradient(rect.x, 0, rect.x + rect.w, 0);
  g.addColorStop(0, 'rgba(255,211,26,0.16)');
  g.addColorStop(1, 'rgba(255,211,26,0.02)');
  ctx.save();
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fill();
  ctx.fillStyle = BRAND.yellow;
  ctx.fillRect(rect.x, rect.y, 4, rect.h);
  diamond(ctx, rect.x + 34, rect.y + rect.h / 2, 9, BRAND.yellow);
  ctx.restore();
}

/** Liste dont les lignes ont des positions libres (sections entre les lignes). */
export class RowList extends ButtonList {
  constructor(
    items: UiItem[],
    private rows: Rect[],
  ) {
    super(items, { cx: 0, y: 0, w: 0, h: 0, gap: 0 } satisfies ListLayout);
  }

  override rect(i: number): Rect {
    return this.rows[i]!;
  }
}

// ───────────────────────────── Options : cadre commun ─────────────────────────────

export const OPTION_TABS = [
  { id: 'settings', label: 'RÉGLAGES' },
  { id: 'controls', label: 'COMMANDES' },
  { id: 'rules', label: 'RÈGLES' },
] as const;

export type OptionTab = (typeof OPTION_TABS)[number]['id'];

/** Onglets des options : [Q] RÉGLAGES / COMMANDES / RÈGLES [E], clic ou touches Q et E. */
export class OptionTabs {
  private rects: Rect[] = [];

  constructor(private active: OptionTab) {}

  /** Onglet demandé pendant ce pas (ou null). */
  update(input: Input<Action>): OptionTab | null {
    const i = OPTION_TABS.findIndex((t) => t.id === this.active);
    const n = OPTION_TABS.length;
    if (input.rawPressed('KeyQ')) return OPTION_TABS[(i + n - 1) % n]!.id;
    if (input.rawPressed('KeyE')) return OPTION_TABS[(i + 1) % n]!.id;
    const p = input.pointer;
    if (p.clicked) {
      const j = this.rects.findIndex((rc) => inRect(rc, p.x, p.y));
      if (j >= 0 && OPTION_TABS[j]!.id !== this.active) return OPTION_TABS[j]!.id;
    }
    return null;
  }

  draw(r: Renderer, input: Input<Action>, right: number, cy: number): void {
    const size = 30;
    const pad = 20;
    const qLabel = input.keyLabel('KeyQ');
    const eLabel = input.keyLabel('KeyE');
    const widths = OPTION_TABS.map((t) => measure(r, t.label, size, 900) + 2 * pad);
    const total = keyWidth(r, qLabel) + 16 + widths.reduce((a, b) => a + b, 0) + 24 * (OPTION_TABS.length - 1) + 16 + keyWidth(r, eLabel);
    let x = right - total;
    x += drawKey(r, x, cy - 24, qLabel) + 16;
    const { ctx } = r;
    const p = input.pointer;
    this.rects = [];
    OPTION_TABS.forEach((t, i) => {
      const w = widths[i]!;
      const rect = { x, y: cy - 28, w, h: 56 };
      this.rects.push(rect);
      if (i) {
        ctx.save();
        ctx.strokeStyle = 'rgba(135,145,173,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 7, cy + 18);
        ctx.lineTo(x - 17, cy - 18);
        ctx.stroke();
        ctx.restore();
      }
      const on = t.id === this.active;
      const hover = !on && inRect(rect, p.x, p.y);
      if (on) {
        ctx.fillStyle = BRAND.yellow;
        ctx.beginPath();
        ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 8);
        ctx.fill();
      }
      label(r, t.label, x + w / 2, cy + size * 0.36, { size, weight: 900, align: 'center', color: on ? BRAND.outlineDark : hover ? THEME.text : THEME.dim });
      x += w + 24;
    });
    drawKey(r, x - 24 + 16, cy - 24, eLabel);
  }
}

/** Fond, titre et onglets communs aux trois écrans d'options. */
export function drawOptionsFrame(r: Renderer, time: number, tabs: OptionTabs, input: Input<Action>): void {
  drawScreenFrame(r, time, 'OPTIONS');
  tabs.draw(r, input, r.width - 96, 120);
}

/** Cadre des écrans de menu (options, choix du mode, préparation) : décor flouté, braises, titre en haut à gauche. */
export function drawScreenFrame(r: Renderer, time: number, title: string): void {
  r.ctx.fillStyle = THEME.bg;
  r.ctx.fillRect(0, 0, r.width, r.height);
  drawCover(r, ART.team, { blur: 14 });
  dim(r, 0.55);
  vignette(r);
  embers(r, time, 30);
  drawTitle(r, title, 96, 178, 104);
}
