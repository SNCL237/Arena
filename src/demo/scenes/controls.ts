import { ButtonList, type Rect, type Renderer, type Scene, drawPanel, inRect } from '../../engine';
import { ACTIONS, ACTION_NAMES, type Shared } from '../ctx';
import { LOOKS } from '../config';
import {
  BRAND,
  type HelpHit,
  OptionTabs,
  THEME,
  diamond,
  drawHelp,
  drawKey,
  drawOptionsFrame,
  drawOrnament,
  helpClicked,
  keyWidth,
  label,
  readUi,
} from '../ui';

const PANEL: Rect = { x: 310, y: 250, w: 1400, h: 690 };
const COL = [1110, 1490];
const ROW_Y0 = 416;
const ROW_STEP = 70;
const KEY = { h: 48, size: 24 };
const DEFAULT_NOTE = 'Une touche ne peut servir qu’une fois.';

/**
 * Commandes : les touches des deux joueurs, modifiables. Refus des doublons et des touches
 * réservées (avec l'explication), retour aux touches par défaut, test des appuis simultanés.
 */
export class ControlsScene implements Scene {
  /** Sélection : une case (joueur, action), ou les boutons du bas. */
  private focus: { area: 'cell'; player: number; row: number } | { area: 'buttons' } = { area: 'cell', player: 0, row: 0 };
  private buttons = new ButtonList(
    [
      { id: 'reset', label: 'PAR DÉFAUT' },
      { id: 'test', label: 'TESTER LE CLAVIER' },
    ],
    { cx: PANEL.x + 70 + 395, y: 846, w: 380, h: 64, gap: 30, direction: 'row' },
  );
  private tabs = new OptionTabs('controls');
  private help: HelpHit[] = [];
  private waiting = false;
  private testing = false;
  private message = '';
  private messageOk = true;
  private time = 0;
  private maxHeld = 0;

  constructor(private s: Shared) {}

  enter(): void {
    this.focus = { area: 'cell', player: 0, row: 0 };
    this.waiting = false;
    this.testing = false;
    this.say('', true);
  }

  exit(): void {
    this.s.input.cancelCapture();
    this.waiting = false;
  }

  private cy(i: number): number {
    return ROW_Y0 + i * ROW_STEP;
  }
  /** Zone cliquable d'une case. */
  private cell(p: number, i: number): Rect {
    return { x: COL[p]! - 150, y: this.cy(i) - 33, w: 300, h: 66 };
  }

  private say(text: string, ok: boolean): void {
    this.message = text;
    this.messageOk = ok;
  }

  private startCapture(player: number, row: number): void {
    const { input, audio } = this.s;
    const action = ACTIONS[row]!;
    this.waiting = true;
    audio.play('confirm');
    this.say(`Appuyez sur la nouvelle touche pour « ${ACTION_NAMES[action]} » (${LOOKS[player]!.name}) — Échap : annuler`, true);
    input.captureNextKey((code) => {
      this.waiting = false;
      if (code === 'Escape') {
        this.say('Modification annulée.', true);
        audio.play('back');
        return;
      }
      const res = input.rebind(player, action, code, ACTION_NAMES);
      if (res.ok) {
        this.say(`« ${ACTION_NAMES[action]} » est maintenant sur ${input.keyLabel(code)}.`, true);
        audio.play('go');
      } else {
        this.say(res.reason, false);
        audio.play('error');
      }
    });
  }

  update(dt: number): void {
    this.time += dt;
    const { input, audio, nav } = this.s;
    if (this.waiting || nav.busy) return;

    // Test du clavier : seules Échap et le clic terminent (toutes les autres touches sont testées).
    if (this.testing) {
      this.maxHeld = Math.max(this.maxHeld, input.heldKeys().length);
      if (input.rawPressed('Escape') || input.pointer.clicked) {
        this.testing = false;
        audio.play('back');
      }
      return;
    }

    const ui = readUi(input);
    if (ui.back || helpClicked(this.help, ui.pointer) === 'back') {
      audio.play('back');
      nav.go('menu', { from: 'options' });
      return;
    }
    const tab = this.tabs.update(input);
    if (tab) {
      audio.play('menu');
      nav.swap(tab);
      return;
    }

    const before = JSON.stringify(this.focus);
    const f = this.focus;
    const last = ACTIONS.length - 1;

    // Clavier
    if (f.area === 'cell') {
      if (ui.up) f.row = (f.row + last) % ACTIONS.length;
      if (ui.down) {
        if (f.row === last) this.focus = { area: 'buttons' };
        else f.row++;
      }
      if (ui.left || ui.right) f.player = 1 - f.player;
      if (ui.confirm) this.startCapture(f.player, f.row);
    } else if (ui.up) {
      this.focus = { area: 'cell', player: this.buttons.index, row: last };
    }

    // Souris : survol et clic sur une case
    const p = ui.pointer;
    if (p.moved || p.clicked) {
      for (let pl = 0; pl < 2; pl++) {
        for (let i = 0; i < ACTIONS.length; i++) {
          if (inRect(this.cell(pl, i), p.x, p.y)) {
            this.focus = { area: 'cell', player: pl, row: i };
            if (p.clicked) this.startCapture(pl, i);
          }
        }
      }
      if (inRect(this.buttons.bounds, p.x, p.y)) this.focus = { area: 'buttons' };
    }

    if (this.focus.area === 'buttons') {
      const res = this.buttons.update(dt, { ...ui, up: false, down: false, confirm: ui.confirm && f.area === 'buttons' });
      if (res.moved) audio.play('menu');
      if (res.activated === 'reset') {
        input.resetBindings();
        audio.play('confirm');
        this.say('Touches remises par défaut.', true);
      } else if (res.activated === 'test') {
        audio.play('confirm');
        this.testing = true;
        this.maxHeld = 0;
      }
    }
    if (JSON.stringify(this.focus) !== before) audio.play('menu');
  }

  render(r: Renderer): void {
    const { input } = this.s;
    const { ctx } = r;
    drawOptionsFrame(r, this.time, this.tabs, input);
    drawPanel(r, PANEL, THEME);

    // En-têtes
    label(r, 'ACTION', PANEL.x + 70, 330, { size: 22, weight: 900, color: THEME.dim, spacing: 3 });
    LOOKS.forEach((look, p) => {
      const c = COL[p]!;
      ctx.fillStyle = look.color;
      ctx.beginPath();
      if (look.head === 'circle') ctx.arc(c - 96, 322, 11, 0, Math.PI * 2);
      else {
        ctx.moveTo(c - 96, 310);
        ctx.lineTo(c - 84, 332);
        ctx.lineTo(c - 108, 332);
        ctx.closePath();
      }
      ctx.fill();
      label(r, look.name.toUpperCase(), c - 74, 333, { size: 30, weight: 900, color: look.color });
    });
    ctx.fillStyle = THEME.panelBorder;
    ctx.fillRect(PANEL.x + 40, 361, PANEL.w - 80, 2);

    // Lignes
    ACTIONS.forEach((a, i) => {
      const cy = this.cy(i);
      if (i % 2 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        ctx.beginPath();
        ctx.roundRect(PANEL.x + 30, cy - 33, PANEL.w - 60, 66, 10);
        ctx.fill();
      }
      label(r, ACTION_NAMES[a], PANEL.x + 70, cy + 10, { size: 30, weight: 800 });
      for (let p = 0; p < 2; p++) {
        const look = LOOKS[p]!;
        const c = COL[p]!;
        const sel = this.focus.area === 'cell' && this.focus.player === p && this.focus.row === i && !this.testing;
        if (sel && this.waiting) {
          // En attente : touche vide en pointillés qui clignote
          const on = Math.sin(this.time * 8) > -0.2;
          ctx.save();
          ctx.setLineDash([8, 6]);
          ctx.strokeStyle = look.color;
          ctx.lineWidth = 3;
          ctx.fillStyle = `${look.color}26`;
          ctx.beginPath();
          ctx.roundRect(c - 32, cy - 26, 64, KEY.h, 8);
          ctx.fill();
          if (on) ctx.stroke();
          ctx.restore();
        } else {
          const key = input.keyLabel(input.getBindings(p)[a]);
          const w = keyWidth(r, key, { ...KEY, minW: KEY.h });
          drawKey(r, c - w / 2, cy - 26, key, { ...KEY, minW: KEY.h, fill: look.color, text: '#ffffff', shadow: look.dark });
        }
        if (sel) {
          ctx.save();
          ctx.strokeStyle = BRAND.yellow;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(c - 110, cy - 38, 220, 76, 12);
          ctx.stroke();
          diamond(ctx, c - 110, cy, 9, BRAND.yellow);
          ctx.restore();
        }
      }
    });

    // Boutons : sélection visible seulement quand le focus est en bas
    const keep = this.buttons.index;
    if (this.focus.area !== 'buttons' || this.testing) this.buttons.index = -1;
    this.buttons.draw(r, THEME, this.time);
    this.buttons.index = keep;
    label(r, DEFAULT_NOTE, PANEL.x + PANEL.w - 70, 886, { size: 22, weight: 700, color: THEME.dim, align: 'right' });

    if (this.message) {
      label(r, this.message, PANEL.x, 992, { size: 24, weight: 800, color: this.messageOk ? THEME.text : THEME.danger });
    }

    if (this.testing) this.drawTest(r);

    this.help = drawHelp(
      r,
      1018,
      this.testing
        ? [{ keys: ['Échap'], text: 'Terminer le test' }]
        : [
            { keys: ['↑', '↓', '←', '→'], text: 'Choisir' },
            { keys: ['Entrée'], text: 'Modifier' },
            { keys: ['Échap'], text: 'Retour', id: 'back' },
          ],
      { right: r.width - 96 },
      input.pointer,
    );
  }

  /** Test des appuis simultanés, par-dessus le tableau. */
  private drawTest(r: Renderer): void {
    const { input } = this.s;
    const { ctx } = r;
    const box: Rect = { x: PANEL.x + 30, y: 300, w: PANEL.w - 60, h: 610 };
    ctx.fillStyle = 'rgba(11,13,20,0.96)';
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 16);
    ctx.fill();
    const cx = box.x + box.w / 2;
    drawOrnament(r, cx, 370, 'TEST DU CLAVIER');
    label(r, 'Appuyez sur plusieurs touches à la fois.', cx, 450, { size: 30, weight: 700, align: 'center' });
    const held = input.heldKeys().map((c) => input.keyLabel(c));
    if (held.length) {
      const widths = held.map((k) => keyWidth(r, k, { h: 64, size: 28, minW: 64 }));
      let x = cx - (widths.reduce((a, b) => a + b, 0) + 16 * (held.length - 1)) / 2;
      held.forEach((k, i) => {
        drawKey(r, x, 530, k, { h: 64, size: 28, minW: 64, fill: BRAND.yellow, text: BRAND.outlineDark, shadow: BRAND.outline });
        x += widths[i]! + 16;
      });
    } else {
      label(r, 'Aucune touche enfoncée', cx, 572, { size: 28, weight: 700, align: 'center', color: THEME.dim });
    }
    label(r, `Maximum détecté simultanément : ${this.maxHeld}`, cx, 700, { size: 28, weight: 800, align: 'center', color: BRAND.yellow });
    label(r, 'Certains claviers ne détectent pas plus de 3 ou 4 touches à la fois.', cx, 750, { size: 24, weight: 600, align: 'center', color: THEME.dim });
  }
}
