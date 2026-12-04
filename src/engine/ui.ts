/**
 * Interface : boutons, listes navigables, curseurs, interrupteurs, panneaux, confirmations,
 * zone qui défile. Générique : aucun texte ni règle de jeu ici, seulement des briques.
 * Tout se pilote au clavier ET à la souris, à partir d'un `UiInput` que le jeu remplit.
 */
import type { Rect } from './collision';
import { clamp } from './math';
import type { Renderer } from './renderer';

export const inRect = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Commandes d'interface pour un pas : le jeu traduit ses touches en intentions. */
export interface UiInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
  pointer: { x: number; y: number; moved: boolean; clicked: boolean; wheel: number };
}

export interface UiTheme {
  bg: string;
  panel: string;
  panelBorder: string;
  text: string;
  dim: string;
  accent: string;
  accent2: string;
  danger: string;
  font: string;
  /** Police des titres (boîtes de confirmation). Par défaut : `font`. */
  displayFont?: string;
  /** Dessin de bouton propre au jeu ; remplace le bouton par défaut partout. */
  button?: (r: Renderer, rect: Rect, label: string, st: ButtonState, time: number) => void;
}

export const DEFAULT_THEME: UiTheme = {
  bg: '#10131c',
  panel: 'rgba(16,19,30,0.86)',
  panelBorder: 'rgba(255,255,255,0.12)',
  text: '#eef1fb',
  dim: '#8791ad',
  accent: '#3aa0ff',
  accent2: '#ffa133',
  danger: '#ff3b4a',
  font: 'system-ui, "Segoe UI", sans-serif',
};

// ───────────────────────────── Logique pure (testée) ─────────────────────────────

/**
 * Élément suivant dans une liste, en sautant les éléments désactivés et en bouclant.
 * Renvoie `i` si aucun autre élément n'est disponible.
 */
export function nextIndex(disabled: readonly boolean[], i: number, delta: 1 | -1): number {
  const n = disabled.length;
  if (n === 0) return -1;
  for (let k = 1; k <= n; k++) {
    const j = (((i + delta * k) % n) + n) % n;
    if (!disabled[j]) return j;
  }
  return i;
}

/** Premier élément actif d'une liste (ou -1). */
export function firstEnabled(disabled: readonly boolean[]): number {
  return disabled.findIndex((d) => !d);
}

/** Valeur suivante d'un curseur : pas fixe, bornes respectées, arrondi propre (0,1 + 0,2 = 0,3). */
export function stepValue(v: number, delta: number, min: number, max: number, step: number): number {
  const steps = Math.round((v - min) / step) + delta;
  // Arrondi au nombre de décimales du pas : évite 0,30000000000000004.
  const decimals = (String(step).split('.')[1] ?? '').length;
  return clamp(Number((min + steps * step).toFixed(decimals)), min, max);
}

/** Valeur d'un curseur à partir d'une position horizontale (clic sur la piste). */
export function valueAt(x: number, track: Rect, min: number, max: number, step: number): number {
  const t = clamp((x - track.x) / track.w, 0, 1);
  return stepValue(min + t * (max - min), 0, min, max, step);
}

// ───────────────────────────── Dessin ─────────────────────────────

export interface ButtonState {
  selected: boolean;
  /** 0 à 1 : enfoncement après validation. */
  press: number;
  disabled?: boolean;
  danger?: boolean;
}

function roundRect(ctx: CanvasRenderingContext2D, r: Rect, radius: number): void {
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, radius);
}

export function drawPanel(r: Renderer, rect: Rect, theme: UiTheme = DEFAULT_THEME, radius = 22): void {
  const { ctx } = r;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  roundRect(ctx, rect, radius);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, rect, radius);
  ctx.strokeStyle = theme.panelBorder;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/** Bouton : mis en avant par la couleur, une lueur, un cadre blanc ET une flèche (pas que la couleur). */
export function drawButton(r: Renderer, rect: Rect, label: string, st: ButtonState, theme: UiTheme = DEFAULT_THEME, time = 0): void {
  if (theme.button) {
    theme.button(r, rect, label, st, time);
    return;
  }
  const { ctx } = r;
  const k = (st.selected && !st.disabled ? 1.035 : 1) * (1 - 0.05 * st.press);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const accent = st.danger ? theme.danger : theme.accent;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  const b: Rect = { x: -rect.w / 2, y: -rect.h / 2, w: rect.w, h: rect.h };
  const radius = Math.min(18, rect.h / 3);
  if (st.selected && !st.disabled) {
    ctx.shadowColor = accent;
    ctx.shadowBlur = 26 + 8 * Math.sin(time * 4);
    const g = ctx.createLinearGradient(b.x, 0, b.x + b.w, 0);
    g.addColorStop(0, accent);
    g.addColorStop(1, st.danger ? '#b3202c' : '#1f5fb8');
    roundRect(ctx, b, radius);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Reflet en haut du bouton
    ctx.save();
    roundRect(ctx, b, radius);
    ctx.clip();
    const hl = ctx.createLinearGradient(0, b.y, 0, b.y + b.h * 0.55);
    hl.addColorStop(0, 'rgba(255,255,255,0.28)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.fillRect(b.x, b.y, b.w, b.h * 0.55);
    ctx.restore();
    // Flèche de sélection
    const ax = b.x + 30 + 4 * Math.sin(time * 6);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(ax, -rect.h * 0.16);
    ctx.lineTo(ax + rect.h * 0.2, 0);
    ctx.lineTo(ax, rect.h * 0.16);
    ctx.closePath();
    ctx.fill();
  } else {
    roundRect(ctx, b, radius);
    ctx.fillStyle = st.disabled ? 'rgba(18,21,32,0.6)' : 'rgba(22,26,40,0.88)';
    ctx.fill();
    ctx.strokeStyle = st.danger ? 'rgba(255,59,74,0.45)' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = st.disabled ? 'rgba(238,241,251,0.3)' : theme.text;
  ctx.font = `800 ${Math.round(rect.h * 0.38)}px ${theme.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 2);
  ctx.restore();
}

/** Curseur horizontal ; `value` entre 0 et 1. Renvoie la piste (pour le clic). */
export function drawSlider(r: Renderer, track: Rect, value: number, selected: boolean, theme: UiTheme = DEFAULT_THEME): void {
  const { ctx } = r;
  const h = track.h;
  ctx.save();
  roundRect(ctx, track, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  const w = Math.max(h, track.w * value);
  const g = ctx.createLinearGradient(track.x, 0, track.x + track.w, 0);
  g.addColorStop(0, theme.accent);
  g.addColorStop(1, theme.accent2);
  roundRect(ctx, { ...track, w }, h / 2);
  ctx.fillStyle = value > 0 ? g : 'rgba(255,255,255,0.12)';
  ctx.fill();
  // Graduations
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let i = 1; i < 10; i++) ctx.fillRect(track.x + (track.w * i) / 10 - 1, track.y + 3, 2, h - 6);
  const kx = track.x + track.w * value;
  ctx.shadowColor = selected ? theme.accent : 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = selected ? 18 : 8;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(kx, track.y + h / 2, h * 0.95, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Interrupteur OUI / NON. */
export function drawToggle(r: Renderer, rect: Rect, on: boolean, selected: boolean, theme: UiTheme = DEFAULT_THEME): void {
  const { ctx } = r;
  ctx.save();
  roundRect(ctx, rect, rect.h / 2);
  ctx.fillStyle = on ? theme.accent : 'rgba(255,255,255,0.14)';
  if (selected) {
    ctx.shadowColor = theme.accent;
    ctx.shadowBlur = 16;
  }
  ctx.fill();
  ctx.shadowBlur = 0;
  const kr = rect.h / 2 - 5;
  const kx = on ? rect.x + rect.w - rect.h / 2 : rect.x + rect.h / 2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(kx, rect.y + rect.h / 2, kr, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = on ? '#ffffff' : theme.dim;
  ctx.font = `800 ${Math.round(rect.h * 0.4)}px ${theme.font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = on ? 'left' : 'right';
  ctx.fillText(on ? 'OUI' : 'NON', on ? rect.x + 16 : rect.x + rect.w - 16, rect.y + rect.h / 2 + 1);
  ctx.restore();
}

/** Bandeau d'aide en bas d'écran : « ↑↓ choisir · Entrée valider · Échap retour ». */
export function drawHints(r: Renderer, text: string, theme: UiTheme = DEFAULT_THEME): void {
  r.text(text, r.width / 2, r.height - 34, { size: 22, align: 'center', color: theme.dim, weight: '600', font: theme.font });
}

// ───────────────────────────── Liste de boutons ─────────────────────────────

export interface UiItem {
  id: string;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  /** Dessin personnalisé (ligne de réglage). Par défaut : un bouton. */
  render?: (r: Renderer, rect: Rect, st: ButtonState) => void;
}

export interface ListLayout {
  /** Centre horizontal (colonne) ou centre de la rangée (ligne). */
  cx: number;
  /** Haut de la liste. */
  y: number;
  w: number;
  h: number;
  gap: number;
  direction?: 'column' | 'row';
}

export interface ListResult {
  /** Identifiant validé pendant ce pas (clavier ou clic). */
  activated: string | null;
  /** La sélection a changé (pour jouer un son). */
  moved: boolean;
  /** Gauche (-1) ou droite (+1) sur l'élément sélectionné (curseurs, interrupteurs). */
  adjust: -1 | 0 | 1;
  /** Clic sur l'élément sélectionné, avec la position (pour un curseur). */
  click: { x: number; y: number } | null;
}

/** Liste navigable : flèches, Entrée, survol et clic. */
export class ButtonList {
  index: number;
  private press = 0;

  constructor(
    public items: UiItem[],
    public layout: ListLayout,
  ) {
    this.index = Math.max(0, firstEnabled(items.map((i) => !!i.disabled)));
  }

  get selected(): UiItem | undefined {
    return this.items[this.index];
  }

  select(id: string): void {
    const i = this.items.findIndex((it) => it.id === id);
    if (i >= 0 && !this.items[i]!.disabled) this.index = i;
  }

  rect(i: number): Rect {
    const L = this.layout;
    if (L.direction === 'row') {
      const total = this.items.length * L.w + (this.items.length - 1) * L.gap;
      return { x: L.cx - total / 2 + i * (L.w + L.gap), y: L.y, w: L.w, h: L.h };
    }
    return { x: L.cx - L.w / 2, y: L.y + i * (L.h + L.gap), w: L.w, h: L.h };
  }

  get bounds(): Rect {
    const a = this.rect(0);
    const b = this.rect(this.items.length - 1);
    return { x: a.x, y: a.y, w: b.x + b.w - a.x, h: b.y + b.h - a.y };
  }

  update(dt: number, ui: UiInput): ListResult {
    this.press = Math.max(0, this.press - dt * 6);
    const res: ListResult = { activated: null, moved: false, adjust: 0, click: null };
    const dis = this.items.map((i) => !!i.disabled);
    const row = this.layout.direction === 'row';
    const prev = row ? ui.left : ui.up;
    const next = row ? ui.right : ui.down;
    const before = this.index;
    if (prev) this.index = nextIndex(dis, this.index, -1);
    if (next) this.index = nextIndex(dis, this.index, 1);
    if (!row) res.adjust = ui.left ? -1 : ui.right ? 1 : 0;

    // Souris : le survol sélectionne, le clic valide.
    const p = ui.pointer;
    let hover = -1;
    this.items.forEach((it, i) => {
      if (!it.disabled && inRect(this.rect(i), p.x, p.y)) hover = i;
    });
    if (hover >= 0 && (p.moved || p.clicked)) this.index = hover;
    res.moved = this.index !== before;

    const cur = this.items[this.index];
    if (cur && !cur.disabled) {
      if (ui.confirm) res.activated = cur.id;
      if (p.clicked && hover === this.index) {
        res.activated = cur.id;
        res.click = { x: p.x, y: p.y };
      }
    }
    if (res.activated) this.press = 1;
    return res;
  }

  draw(r: Renderer, theme: UiTheme = DEFAULT_THEME, time = 0): void {
    this.items.forEach((it, i) => {
      const st: ButtonState = {
        selected: i === this.index,
        press: i === this.index ? this.press : 0,
        disabled: it.disabled ?? false,
        danger: it.danger ?? false,
      };
      const rect = this.rect(i);
      if (it.render) it.render(r, rect, st);
      else drawButton(r, rect, it.label, st, theme, time);
    });
  }
}

// ───────────────────────────── Confirmation ─────────────────────────────

export interface ConfirmOptions {
  title: string;
  message: string;
  yes: string;
  no: string;
  /** Action destructrice : bouton « oui » en rouge. */
  danger?: boolean;
}

/** Boîte de confirmation modale. La réponse par défaut est la plus sûre (« non »). */
export class ConfirmBox {
  open = false;
  private opts: ConfirmOptions | null = null;
  private list: ButtonList | null = null;
  private t = 0;

  show(opts: ConfirmOptions, cx: number, cy: number): void {
    this.opts = opts;
    this.open = true;
    this.t = 0;
    this.list = new ButtonList(
      [
        { id: 'yes', label: opts.yes, danger: opts.danger ?? false },
        { id: 'no', label: opts.no },
      ],
      { cx, y: cy + 50, w: 320, h: 84, gap: 32, direction: 'row' },
    );
    this.list.index = 1;
  }

  /** 'yes', 'no' (Échap compte pour non), ou null tant que rien n'est choisi. */
  update(dt: number, ui: UiInput): { answer: 'yes' | 'no' | null; moved: boolean } {
    if (!this.open || !this.list) return { answer: null, moved: false };
    this.t += dt;
    if (ui.back) {
      this.open = false;
      return { answer: 'no', moved: false };
    }
    const res = this.list.update(dt, ui);
    if (res.activated) {
      this.open = false;
      return { answer: res.activated as 'yes' | 'no', moved: false };
    }
    return { answer: null, moved: res.moved };
  }

  draw(r: Renderer, theme: UiTheme = DEFAULT_THEME, time = 0): void {
    if (!this.open || !this.opts || !this.list) return;
    const { ctx } = r;
    const k = Math.min(1, this.t / 0.15);
    ctx.save();
    ctx.fillStyle = `rgba(4,5,10,${0.8 * k})`;
    ctx.fillRect(0, 0, r.width, r.height);
    const b = this.list.bounds;
    const cx = b.x + b.w / 2;
    const panel: Rect = { x: cx - 440, y: b.y - 250, w: 880, h: 400 };
    ctx.globalAlpha = k;
    ctx.translate(cx, panel.y + panel.h / 2);
    ctx.scale(0.94 + 0.06 * k, 0.94 + 0.06 * k);
    ctx.translate(-cx, -(panel.y + panel.h / 2));
    drawPanel(r, panel, theme);
    if (this.opts.danger) {
      ctx.fillStyle = theme.danger;
      ctx.fillRect(panel.x + 40, panel.y, panel.w - 80, 4);
    }
    const title = theme.displayFont ? { weight: '400', font: theme.displayFont, size: 52 } : { weight: '900', font: theme.font, size: 44 };
    r.text(this.opts.title, cx, panel.y + 100, { ...title, align: 'center', color: theme.text });
    r.text(this.opts.message, cx, panel.y + 160, { size: 28, align: 'center', weight: '700', color: theme.dim, font: theme.font });
    this.list.draw(r, theme, time);
    ctx.restore();
  }
}

// ───────────────────────────── Zone qui défile ─────────────────────────────

/** Contenu plus haut que sa zone : flèches, molette, glissement doux. */
export class ScrollView {
  offset = 0;
  private target = 0;
  contentHeight = 0;

  constructor(public rect: Rect) {}

  get max(): number {
    return Math.max(0, this.contentHeight - this.rect.h);
  }

  update(dt: number, ui: UiInput, speed = 900): void {
    if (ui.down) this.target += 140;
    if (ui.up) this.target -= 140;
    if (ui.pointer.wheel) this.target += ui.pointer.wheel;
    this.target = clamp(this.target, 0, this.max);
    this.offset += (this.target - this.offset) * Math.min(1, dt * 12);
    void speed;
  }

  scrollBy(dy: number): void {
    this.target = clamp(this.target + dy, 0, this.max);
  }

  /** Dessine le contenu (coordonnées locales : 0 = haut du contenu), découpé à la zone. */
  draw(r: Renderer, content: (ctx: CanvasRenderingContext2D) => void, theme: UiTheme = DEFAULT_THEME): void {
    const { ctx } = r;
    const { x, y, w, h } = this.rect;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.translate(x, y - this.offset);
    content(ctx);
    ctx.restore();
    // Fondus haut/bas quand il reste du contenu
    const fade = (yy: number, down: boolean): void => {
      const g = ctx.createLinearGradient(0, yy, 0, yy + (down ? -60 : 60));
      g.addColorStop(0, 'rgba(16,19,30,0.95)');
      g.addColorStop(1, 'rgba(16,19,30,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, down ? yy - 60 : yy, w, 60);
    };
    if (this.offset > 2) fade(y, false);
    if (this.offset < this.max - 2) fade(y + h, true);
    // Barre de défilement
    if (this.max > 0) {
      const bh = Math.max(60, (h * h) / this.contentHeight);
      const by = y + ((h - bh) * this.offset) / this.max;
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(x + w + 14, y, 6, h);
      ctx.fillStyle = theme.accent;
      ctx.fillRect(x + w + 14, by, 6, bh);
    }
  }
}
