import { type ButtonState, type Rect, type Renderer, type Scene, drawPanel } from '../../engine';
import type { Shared } from '../ctx';
import type { GameMode } from '../roster';
import {
  ART,
  BRAND,
  type HelpHit,
  RowList,
  THEME,
  diamond,
  drawArenaButton,
  drawHelp,
  drawScreenFrame,
  drawTitle,
  helpClicked,
  label,
  readUi,
  wrapText,
} from '../ui';

const CARD_W = 700;
const CARD_H = 600;
const CARD_Y = 250;
const CARDS: Rect[] = [
  { x: 1010 - 20 - CARD_W, y: CARD_Y, w: CARD_W, h: CARD_H },
  { x: 1010 + 20, y: CARD_Y, w: CARD_W, h: CARD_H },
];
const BACK: Rect = { x: 1010 - 170, y: 902, w: 340, h: 84 };

interface ModeCard {
  id: GameMode;
  title: string;
  tag: string;
  text: string;
  art: () => HTMLImageElement | null;
}

const MODES: ModeCard[] = [
  { id: 'solo', title: 'SOLO', tag: '1 JOUEUR · 1 À 3 BOTS', text: 'Affrontez 1 à 3 bots.', art: () => ART.solo },
  { id: 'multi', title: 'MULTIJOUEUR', tag: '2 JOUEURS · 0 À 2 BOTS', text: '2 joueurs sur le même clavier, + bots si vous voulez.', art: () => ART.team },
];

/** Choix du mode : deux grandes cartes (SOLO, MULTIJOUEUR) et RETOUR. */
export class ModeScene implements Scene {
  private list: RowList;
  private help: HelpHit[] = [];
  private time = 0;
  /** Temps depuis le dernier changement de sélection (mise en avant progressive de la carte). */
  private selT = 1;
  private lastIndex = 0;

  constructor(private s: Shared) {
    this.list = new RowList(
      [
        ...MODES.map((m) => ({ id: m.id, label: m.title, render: (r: Renderer, rect: Rect, st: ButtonState) => this.drawCard(r, rect, m, st) })),
        { id: 'back', label: 'RETOUR', render: (r: Renderer, rect: Rect, st: ButtonState) => drawArenaButton(r, rect, 'RETOUR', st) },
      ],
      [...CARDS, BACK],
    );
  }

  /** `from` : le mode d'où l'on revient (sélection gardée dessus). */
  enter(data?: unknown): void {
    const from = (data as { from?: GameMode } | undefined)?.from;
    this.list.select(from ?? 'solo');
    this.lastIndex = this.list.index;
    this.selT = 1;
  }

  update(dt: number): void {
    this.time += dt;
    this.selT += dt;
    const { audio, nav } = this.s;
    if (nav.busy) return;
    const ui = readUi(this.s.input);
    if (ui.back || helpClicked(this.help, ui.pointer) === 'back') {
      audio.play('back');
      nav.go('menu');
      return;
    }
    // Clavier : ← → entre les cartes, ↓ vers RETOUR, ↑ revient aux cartes.
    const before = this.list.index;
    const id = this.list.selected?.id;
    if (id === 'back') {
      if (ui.up) this.list.select(this.lastCard);
    } else {
      if (ui.left || ui.right) this.list.select(id === 'solo' ? 'multi' : 'solo');
      if (ui.down) this.list.select('back');
    }
    const res = this.list.update(dt, { ...ui, up: false, down: false });
    if (this.list.index !== before) {
      audio.play('menu');
      if (this.list.selected?.id !== 'back') this.lastCard = this.list.selected!.id as GameMode;
    } else if (res.moved) audio.play('menu');
    if (this.list.index !== this.lastIndex) {
      this.lastIndex = this.list.index;
      this.selT = 0;
    }
    if (res.activated === 'back') {
      audio.play('back');
      nav.go('menu');
    } else if (res.activated === 'solo' || res.activated === 'multi') {
      audio.play('confirm');
      nav.go('setup', { mode: res.activated });
    }
  }

  private lastCard: GameMode = 'solo';

  private drawCard(r: Renderer, rect: Rect, m: ModeCard, st: ButtonState): void {
    const { ctx } = r;
    const sel = st.selected;
    const k = sel ? 1 - (1 - Math.min(1, this.selT / 0.12)) ** 3 : 0;
    ctx.save();
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const scale = (1 + 0.02 * k) * (1 - 0.03 * st.press);
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);

    // Relief de la carte sélectionnée, comme les boutons.
    if (sel) {
      ctx.fillStyle = BRAND.outline;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y + 8, rect.w, rect.h, 22);
      ctx.fill();
    }
    drawPanel(r, rect, THEME);

    // Illustration avec les Commandos.
    const art = { x: rect.x + 16, y: rect.y + 16, w: rect.w - 32, h: 330 };
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(art.x, art.y, art.w, art.h, 14);
    ctx.clip();
    const img = m.art();
    if (img) {
      const s = Math.max(art.w / img.width, art.h / img.height);
      const iw = img.width * s;
      const ih = img.height * s;
      ctx.drawImage(img, art.x + (art.w - iw) / 2, art.y + (art.h - ih) * 0.3, iw, ih);
    } else {
      ctx.fillStyle = '#1b2030';
      ctx.fillRect(art.x, art.y, art.w, art.h);
    }
    const g = ctx.createLinearGradient(0, art.y + art.h * 0.45, 0, art.y + art.h);
    g.addColorStop(0, 'rgba(16,19,30,0)');
    g.addColorStop(1, 'rgba(16,19,30,0.95)');
    ctx.fillStyle = g;
    ctx.fillRect(art.x, art.y, art.w, art.h);
    if (!sel) {
      ctx.fillStyle = 'rgba(6,8,13,0.45)';
      ctx.fillRect(art.x, art.y, art.w, art.h);
    }
    ctx.restore();

    // Titre, sous-titre, description.
    const tx = rect.x + 48;
    if (sel) diamond(ctx, rect.x + 24, rect.y + 402, 9 * k, BRAND.yellow);
    drawTitle(r, m.title, tx, rect.y + 430, 72, 'left', sel ? 1 : 0.75);
    label(r, m.tag, tx, rect.y + 482, { size: 22, weight: 900, color: sel ? BRAND.yellow : THEME.dim, spacing: 3 });
    ctx.font = `700 28px ${THEME.font}`;
    wrapText(ctx, m.text, rect.w - 96).forEach((line, i) =>
      label(r, line, tx, rect.y + 534 + i * 38, { size: 28, weight: 700, color: sel ? THEME.text : THEME.dim }),
    );

    // Cadre jaune de la carte sélectionnée.
    if (sel) {
      ctx.strokeStyle = BRAND.yellow;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 22);
      ctx.stroke();
    }
    ctx.restore();
  }

  render(r: Renderer): void {
    drawScreenFrame(r, this.time, 'JOUER');
    label(r, 'CHOISISSEZ UN MODE', r.width - 96, 140, { size: 26, weight: 900, color: BRAND.yellow, spacing: 6, align: 'right' });
    this.list.draw(r, THEME, this.time);
    this.help = drawHelp(
      r,
      1018,
      [
        { keys: ['←', '→'], text: 'Choisir' },
        { keys: ['Entrée'], text: 'Valider' },
        { keys: ['Échap'], text: 'Retour', id: 'back' },
      ],
      { right: r.width - 96 },
      this.s.input.pointer,
    );
  }
}
