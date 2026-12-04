import { ButtonList, type ButtonState, ConfirmBox, type Rect, type Renderer, type Scene } from '../../engine';
import type { Shared } from '../ctx';
import {
  ART,
  BRAND,
  type HelpHit,
  THEME,
  diamond,
  dim,
  drawCover,
  drawHelp,
  drawLogo,
  drawTitle,
  drawVersion,
  embers,
  helpClicked,
  label,
  measure,
  readUi,
  shade,
  vignette,
} from '../ui';

/** Bord droit du texte des entrées (et de la bande de sélection). */
const TEXT_RIGHT = 1900;
const BAND_RIGHT = 1956;
const ENTRY_SIZE = 52;

/** Menu principal : JOUER, OPTIONS, QUITTER, alignés à droite sur l'illustration du Commando. */
export class MenuScene implements Scene {
  private list: ButtonList;
  private confirm = new ConfirmBox();
  private time = 0;
  /** Temps depuis le dernier changement de sélection (glissement de la bande). */
  private selT = 1;
  private lastIndex = 0;
  /** Après QUITTER, si le navigateur garde l'onglet ouvert. */
  private bye = false;
  private byeHits: HelpHit[] = [];

  constructor(private s: Shared) {
    const entry = (rect: Rect, text: string, st: ButtonState): void => this.drawEntry(rect, text, st);
    this.list = new ButtonList(
      [
        { id: 'play', label: 'JOUER', render: (_r, rect, st) => entry(rect, 'JOUER', st) },
        { id: 'options', label: 'OPTIONS', render: (_r, rect, st) => entry(rect, 'OPTIONS', st) },
        { id: 'quit', label: 'QUITTER', danger: true, render: (_r, rect, st) => entry(rect, 'QUITTER', st) },
      ],
      { cx: BAND_RIGHT - 310, y: 602, w: 620, h: 76, gap: 16 },
    );
  }

  /** `from` : l'écran d'où l'on revient, pour garder la sélection dessus. */
  enter(data?: unknown): void {
    this.bye = false;
    const from = (data as { from?: string } | undefined)?.from;
    this.list.select(from === 'options' ? 'options' : 'play');
    this.lastIndex = this.list.index;
    this.selT = 1;
  }

  update(dt: number): void {
    this.time += dt;
    this.selT += dt;
    const { audio, nav } = this.s;
    const ui = readUi(this.s.input);
    if (nav.busy) return;

    if (this.bye) {
      if (ui.confirm || ui.back || helpClicked(this.byeHits, ui.pointer)) {
        audio.play('menu');
        this.bye = false;
        this.list.select('play');
        this.lastIndex = this.list.index;
      }
      return;
    }

    if (this.confirm.open) {
      const c = this.confirm.update(dt, ui);
      if (c.moved) audio.play('menu');
      if (c.answer === 'yes') this.quit();
      else if (c.answer === 'no') audio.play('back');
      return;
    }

    if (ui.back) {
      this.list.select('quit');
      this.askQuit();
      return;
    }
    const res = this.list.update(dt, ui);
    if (res.moved) audio.play('menu');
    if (this.list.index !== this.lastIndex) {
      this.lastIndex = this.list.index;
      this.selT = 0;
    }
    if (res.activated === 'play') {
      audio.play('confirm');
      nav.go('play', { newMatch: true });
    } else if (res.activated === 'options') {
      audio.play('confirm');
      nav.go('settings');
    } else if (res.activated === 'quit') {
      this.askQuit();
    }
  }

  private askQuit(): void {
    this.s.audio.play('confirm');
    this.confirm.show({ title: 'QUITTER ARENA ?', message: 'Voulez-vous vraiment quitter le jeu ?', yes: 'QUITTER', no: 'ANNULER', danger: true }, 1010, 560);
  }

  private quit(): void {
    // Un navigateur ne ferme que les onglets ouverts par une page : on essaie, sinon on remercie.
    window.close();
    window.setTimeout(() => {
      if (!window.closed) this.bye = true;
    }, 200);
  }

  /** Entrée de menu alignée à droite ; sélectionnée : bande jaune (rouge pour QUITTER) et losange. */
  private drawEntry(rect: Rect, text: string, st: ButtonState): void {
    const { r } = this.s;
    const { ctx } = r;
    const cy = rect.y + rect.h / 2;
    const base = cy + ENTRY_SIZE * 0.36;
    if (!st.selected) {
      label(r, text, TEXT_RIGHT, base, { size: ENTRY_SIZE, weight: 900, align: 'right' });
      return;
    }
    const col = st.danger ? THEME.danger : BRAND.yellow;
    const rgb = st.danger ? '255,59,74' : '255,211,26';
    const k = 1 - (1 - Math.min(1, this.selT / 0.12)) ** 3;
    const bw = rect.w * k;
    const g = ctx.createLinearGradient(BAND_RIGHT - bw, 0, BAND_RIGHT, 0);
    g.addColorStop(0, `rgba(${rgb},0)`);
    g.addColorStop(1, `rgba(${rgb},${0.26 + 0.3 * st.press})`);
    ctx.fillStyle = g;
    ctx.fillRect(BAND_RIGHT - bw, rect.y, bw, rect.h);
    ctx.fillStyle = col;
    ctx.fillRect(BAND_RIGHT - 4, rect.y, 4, rect.h);
    const tx = TEXT_RIGHT - 12 * k;
    diamond(ctx, tx - measure(r, text, ENTRY_SIZE, 900) - 30, cy, 11 * k, col);
    label(r, text, tx, base, { size: ENTRY_SIZE, weight: 900, align: 'right', color: col });
  }

  render(r: Renderer): void {
    const { ctx } = r;
    ctx.fillStyle = THEME.bg;
    ctx.fillRect(0, 0, r.width, r.height);

    if (this.bye) {
      drawCover(r, ART.team);
      dim(r, 0.62);
      vignette(r);
      embers(r, this.time, 50);
      drawLogo(r, r.width / 2, 170, 620);
      drawTitle(r, 'MERCI D’AVOIR JOUÉ !', r.width / 2, 640, 100, 'center');
      label(r, 'Vous pouvez fermer cet onglet.', r.width / 2, 730, { size: 32, weight: 700, align: 'center', alpha: 0.8 });
      this.byeHits = drawHelp(r, 840, [{ keys: ['Entrée'], text: 'Revenir au menu', id: 'back' }], { center: r.width / 2 }, this.s.input.pointer);
      drawVersion(r);
      return;
    }

    drawCover(r, ART.solo);
    dim(r, 0.15);
    shade(r, 'right', 0.9);
    shade(r, 'top', 0.75, 0.6);
    shade(r, 'bottom', 0.85, 0.55);
    embers(r, this.time, 40, { x: r.width * 0.45, y: 0, w: r.width * 0.55, h: r.height });

    const lh = drawLogo(r, 80 + 380, 64, 760);
    label(r, 'DUEL LOCAL · 2 JOUEURS', 96, 64 + lh + 52, { size: 26, weight: 900, color: BRAND.yellow, spacing: 6 });

    this.list.draw(r, THEME, this.time);
    ctx.strokeStyle = BRAND.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(1360, 870);
    ctx.lineTo(BAND_RIGHT, 870);
    ctx.stroke();
    drawHelp(r, 896, [{ keys: ['↑', '↓'], text: 'Choisir' }, { keys: ['Entrée'], text: 'Valider' }], { right: BAND_RIGHT });
    drawVersion(r);
    this.confirm.draw(r, THEME, this.time);
  }
}
