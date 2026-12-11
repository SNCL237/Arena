import { ButtonList, type Rect, type Renderer, type Scene, drawPanel, inRect, padLabel } from '../../engine';
import { ACTIONS, ACTION_NAMES, type Action, type Shared } from '../ctx';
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
  measure,
  readUi,
} from '../ui';

const PANEL: Rect = { x: 310, y: 250, w: 1400, h: 690 };
const COL = [1110, 1490];
const ROW_Y0 = 408;
const ROW_STEP = 62;
const KEY = { h: 46, size: 22 };
const MODES = [
  { id: 'keyboard', label: 'CLAVIER' },
  { id: 'pad', label: 'MANETTE' },
] as const;
type Mode = (typeof MODES)[number]['id'];
/** Ligne du tableau : le choix de la manette (mode manette) ou une action. */
type Row = 'device' | Action;

/**
 * Commandes : clavier ou manette (PS4, Xbox), pour les deux joueurs, modifiables. Refus des
 * doublons et des touches réservées (avec l'explication), retour aux réglages par défaut,
 * test des appuis simultanés (clavier) ou des boutons (manette).
 */
export class ControlsScene implements Scene {
  private mode: Mode = 'keyboard';
  /** Sélection : le choix clavier / manette, une case (joueur, ligne), ou les boutons du bas. */
  private focus: { area: 'mode' } | { area: 'cell'; player: number; row: number } | { area: 'buttons' } = { area: 'cell', player: 0, row: 0 };
  private buttons = new ButtonList(
    [
      { id: 'reset', label: 'PAR DÉFAUT' },
      { id: 'test', label: 'TESTER LE CLAVIER' },
    ],
    { cx: PANEL.x + 70 + 395, y: 846, w: 380, h: 64, gap: 30, direction: 'row' },
  );
  private tabs = new OptionTabs('controls');
  private help: HelpHit[] = [];
  private modeRects: Rect[] = [];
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
    this.s.input.cancelPadCapture();
    this.waiting = false;
  }

  private get rows(): Row[] {
    return this.mode === 'pad' ? ['device', ...ACTIONS] : [...ACTIONS];
  }

  private cy(i: number): number {
    return ROW_Y0 + i * ROW_STEP;
  }
  /** Zone cliquable d'une case. */
  private cell(p: number, i: number): Rect {
    return { x: COL[p]! - 160, y: this.cy(i) - 29, w: 320, h: 58 };
  }

  private say(text: string, ok: boolean): void {
    this.message = text;
    this.messageOk = ok;
  }

  private setMode(m: Mode): void {
    if (m === this.mode) return;
    this.mode = m;
    this.buttons.items[1]!.label = m === 'pad' ? 'TESTER LA MANETTE' : 'TESTER LE CLAVIER';
    if (this.focus.area === 'cell') this.focus.row = Math.min(this.focus.row, this.rows.length - 1);
    this.say('', true);
    this.s.audio.play('menu');
  }

  /** Valider une case : changer la manette (ligne « Manette ») ou attendre la nouvelle commande. */
  private activate(player: number, rowIndex: number): void {
    const { input, audio } = this.s;
    const row = this.rows[rowIndex]!;
    if (row === 'device') {
      input.cyclePadSlot(player);
      audio.play('confirm');
      const pad = input.padOf(player);
      const slot = input.padSlot(player);
      this.say(slot < 0 ? `${LOOKS[player]!.name} joue sans manette.` : pad ? `${LOOKS[player]!.name} : ${pad.name} (n° ${slot + 1}).` : `${LOOKS[player]!.name} : manette n° ${slot + 1}, pas encore branchée.`, true);
      return;
    }
    if (this.mode === 'pad') this.capturePad(player, row);
    else this.captureKey(player, row);
  }

  private captureKey(player: number, action: Action): void {
    const { input, audio } = this.s;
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

  private capturePad(player: number, action: Action): void {
    const { input, audio } = this.s;
    if (!input.padOf(player)) {
      audio.play('error');
      this.say(`Aucune manette branchée pour ${LOOKS[player]!.name} : branchez une manette PS4 ou Xbox et appuyez sur un de ses boutons.`, false);
      return;
    }
    this.waiting = true;
    audio.play('confirm');
    this.say(`Appuyez sur un bouton de la manette pour « ${ACTION_NAMES[action]} » (${LOOKS[player]!.name}) — Échap : annuler`, true);
    input.captureNextPad(player, (code) => {
      this.waiting = false;
      if (code === null) {
        this.say('Modification annulée.', true);
        audio.play('back');
        return;
      }
      const res = input.rebindPad(player, action, code, ACTION_NAMES);
      if (res.ok) {
        this.say(`« ${ACTION_NAMES[action]} » est maintenant sur ${input.padLabel(player, code)}.`, true);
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

    // Test : seules Échap, le clic ou le bouton Options / Menu terminent.
    if (this.testing) {
      if (this.mode === 'keyboard') this.maxHeld = Math.max(this.maxHeld, input.heldKeys().length);
      if (input.rawPressed('Escape') || input.pointer.clicked || input.padMenu().start) {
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
    const last = this.rows.length - 1;

    // Clavier et manette
    if (f.area === 'mode') {
      if (ui.left) this.setMode('keyboard');
      if (ui.right) this.setMode('pad');
      if (ui.confirm) this.setMode(this.mode === 'pad' ? 'keyboard' : 'pad');
      if (ui.down) this.focus = { area: 'cell', player: 0, row: 0 };
    } else if (f.area === 'cell') {
      if (ui.up) {
        if (f.row === 0) this.focus = { area: 'mode' };
        else f.row--;
      }
      if (ui.down) {
        if (f.row === last) this.focus = { area: 'buttons' };
        else f.row++;
      }
      if (ui.left || ui.right) f.player = 1 - f.player;
      if (ui.confirm) this.activate(f.player, f.row);
    } else if (ui.up) {
      this.focus = { area: 'cell', player: this.buttons.index, row: last };
    }

    // Souris : survol et clic
    const p = ui.pointer;
    if (p.moved || p.clicked) {
      this.modeRects.forEach((rc, i) => {
        if (inRect(rc, p.x, p.y)) {
          this.focus = { area: 'mode' };
          if (p.clicked) this.setMode(MODES[i]!.id);
        }
      });
      for (let pl = 0; pl < 2; pl++) {
        for (let i = 0; i < this.rows.length; i++) {
          if (inRect(this.cell(pl, i), p.x, p.y)) {
            this.focus = { area: 'cell', player: pl, row: i };
            if (p.clicked) this.activate(pl, i);
          }
        }
      }
      if (inRect(this.buttons.bounds, p.x, p.y)) this.focus = { area: 'buttons' };
    }

    if (this.focus.area === 'buttons') {
      const res = this.buttons.update(dt, { ...ui, up: false, down: false, confirm: ui.confirm && f.area === 'buttons' });
      if (res.moved) audio.play('menu');
      if (res.activated === 'reset') {
        if (this.mode === 'pad') input.resetPadBindings();
        else input.resetBindings();
        audio.play('confirm');
        this.say(this.mode === 'pad' ? 'Boutons de manette remis par défaut.' : 'Touches remises par défaut.', true);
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
    this.drawModeSwitch(r);
    drawPanel(r, PANEL, THEME);

    // En-têtes
    label(r, 'ACTION', PANEL.x + 70, 322, { size: 22, weight: 900, color: THEME.dim, spacing: 3 });
    LOOKS.forEach((look, p) => {
      const c = COL[p]!;
      ctx.fillStyle = look.color;
      ctx.beginPath();
      if (look.head === 'circle') ctx.arc(c - 96, 314, 11, 0, Math.PI * 2);
      else {
        ctx.moveTo(c - 96, 302);
        ctx.lineTo(c - 84, 324);
        ctx.lineTo(c - 108, 324);
        ctx.closePath();
      }
      ctx.fill();
      label(r, look.name.toUpperCase(), c - 74, 325, { size: 30, weight: 900, color: look.color });
    });
    ctx.fillStyle = THEME.panelBorder;
    ctx.fillRect(PANEL.x + 40, 352, PANEL.w - 80, 2);

    // Lignes
    this.rows.forEach((row, i) => {
      const cy = this.cy(i);
      if (i % 2 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        ctx.beginPath();
        ctx.roundRect(PANEL.x + 30, cy - 29, PANEL.w - 60, 58, 10);
        ctx.fill();
      }
      label(r, row === 'device' ? 'Manette' : ACTION_NAMES[row], PANEL.x + 70, cy + 10, { size: 28, weight: 800, color: row === 'device' ? BRAND.yellow : THEME.text });
      for (let p = 0; p < 2; p++) {
        const look = LOOKS[p]!;
        const c = COL[p]!;
        const sel = this.focus.area === 'cell' && this.focus.player === p && this.focus.row === i && !this.testing;
        if (row === 'device') this.drawDevice(r, p, c, cy);
        else if (sel && this.waiting) {
          // En attente : touche vide en pointillés qui clignote
          const on = Math.sin(this.time * 8) > -0.2;
          ctx.save();
          ctx.setLineDash([8, 6]);
          ctx.strokeStyle = look.color;
          ctx.lineWidth = 3;
          ctx.fillStyle = `${look.color}26`;
          ctx.beginPath();
          ctx.roundRect(c - 32, cy - 24, 64, KEY.h, 8);
          ctx.fill();
          if (on) ctx.stroke();
          ctx.restore();
        } else {
          const key = this.mode === 'pad' ? input.padLabel(p, input.getPadBindings(p)[row]) : input.keyLabel(input.getBindings(p)[row]);
          const w = keyWidth(r, key, { ...KEY, minW: KEY.h });
          const off = this.mode === 'pad' && !input.padOf(p);
          ctx.save();
          if (off) ctx.globalAlpha = 0.45;
          drawKey(r, c - w / 2, cy - 24, key, { ...KEY, minW: KEY.h, fill: look.color, text: '#ffffff', shadow: look.dark });
          ctx.restore();
        }
        if (sel) {
          ctx.save();
          ctx.strokeStyle = BRAND.yellow;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(c - 160, cy - 33, 320, 66, 12);
          ctx.stroke();
          diamond(ctx, c - 160, cy, 9, BRAND.yellow);
          ctx.restore();
        }
      }
    });

    // Boutons : sélection visible seulement quand le focus est en bas
    const keep = this.buttons.index;
    if (this.focus.area !== 'buttons' || this.testing) this.buttons.index = -1;
    this.buttons.draw(r, THEME, this.time);
    this.buttons.index = keep;
    const note = this.mode === 'pad' ? 'Manettes PS4 et Xbox · croix toujours active' : 'Une touche ne peut servir qu’une fois.';
    label(r, note, PANEL.x + PANEL.w - 70, 886, { size: 22, weight: 700, color: THEME.dim, align: 'right' });

    if (this.message) {
      label(r, this.message, PANEL.x, 992, { size: 24, weight: 800, color: this.messageOk ? THEME.text : THEME.danger });
    } else if (this.mode === 'pad' && input.pads.pads.length === 0) {
      label(r, 'Aucune manette détectée : branchez une manette PS4 ou Xbox, puis appuyez sur un de ses boutons.', PANEL.x, 992, { size: 24, weight: 700, color: THEME.dim });
    }

    if (this.testing) {
      if (this.mode === 'pad') this.drawPadTest(r);
      else this.drawTest(r);
    }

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

  /** Sélecteur CLAVIER / MANETTE au-dessus du tableau. */
  private drawModeSwitch(r: Renderer): void {
    const { ctx } = r;
    const w = 230;
    const h = 50;
    const y = 180;
    const x0 = PANEL.x + PANEL.w / 2 - w - 4;
    this.modeRects = [];
    ctx.save();
    ctx.fillStyle = 'rgba(16,19,30,0.86)';
    ctx.beginPath();
    ctx.roundRect(x0 - 6, y - 6, 2 * w + 20, h + 12, 14);
    ctx.fill();
    ctx.restore();
    MODES.forEach((m, i) => {
      const rect = { x: x0 + i * (w + 8), y, w, h };
      this.modeRects.push(rect);
      const on = m.id === this.mode;
      if (on) {
        ctx.fillStyle = BRAND.yellow;
        ctx.beginPath();
        ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10);
        ctx.fill();
      }
      label(r, m.label, rect.x + w / 2, y + h / 2 + 10, { size: 26, weight: 900, align: 'center', spacing: 2, color: on ? BRAND.outlineDark : THEME.dim });
    });
    if (this.focus.area === 'mode') {
      ctx.save();
      ctx.strokeStyle = BRAND.yellow;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x0 - 10, y - 10, 2 * w + 28, h + 20, 16);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Case « Manette » : nom de la manette du joueur, ou son absence. */
  private drawDevice(r: Renderer, p: number, cx: number, cy: number): void {
    const { input } = this.s;
    const slot = input.padSlot(p);
    const pad = input.padOf(p);
    const text = slot < 0 ? 'Aucune' : pad ? `${pad.name} · n° ${slot + 1}` : `N° ${slot + 1} · non branchée`;
    const look = LOOKS[p]!;
    const w = measure(r, text, 22, 800) + 40;
    const { ctx } = r;
    ctx.save();
    ctx.fillStyle = pad ? `${look.color}33` : 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = pad ? look.color : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - 22, w, 44, 22);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(r, text, cx, cy + 8, { size: 22, weight: 800, align: 'center', color: pad ? THEME.text : THEME.dim });
  }

  /** Test des appuis simultanés, par-dessus le tableau. */
  private drawTest(r: Renderer): void {
    const { input } = this.s;
    const cx = this.testBox(r, 'TEST DU CLAVIER');
    label(r, 'Appuyez sur plusieurs touches à la fois.', cx, 450, { size: 30, weight: 700, align: 'center' });
    this.drawKeyRow(r, cx, 530, input.heldKeys().map((c) => input.keyLabel(c)), 'Aucune touche enfoncée');
    label(r, `Maximum détecté simultanément : ${this.maxHeld}`, cx, 700, { size: 28, weight: 800, align: 'center', color: BRAND.yellow });
    label(r, 'Certains claviers ne détectent pas plus de 3 ou 4 touches à la fois.', cx, 750, { size: 24, weight: 600, align: 'center', color: THEME.dim });
  }

  /** Test des manettes : boutons enfoncés sur chacune. */
  private drawPadTest(r: Renderer): void {
    const { input } = this.s;
    const cx = this.testBox(r, 'TEST DES MANETTES');
    const pads = input.pads.pads;
    if (pads.length === 0) {
      label(r, 'Aucune manette détectée.', cx, 520, { size: 30, weight: 700, align: 'center' });
      label(r, 'Branchez une manette PS4 ou Xbox, puis appuyez sur un de ses boutons.', cx, 570, { size: 24, weight: 600, align: 'center', color: THEME.dim });
      return;
    }
    label(r, 'Appuyez sur les boutons de chaque manette.', cx, 440, { size: 30, weight: 700, align: 'center' });
    pads.slice(0, 2).forEach((pad, i) => {
      const y = 500 + i * 170;
      const owner = [0, 1].filter((p) => input.padSlot(p) === i).map((p) => LOOKS[p]!.name);
      label(r, `${pad.name} n° ${i + 1}${owner.length ? ` — ${owner.join(', ')}` : ''}`, cx, y, { size: 26, weight: 900, align: 'center', color: BRAND.yellow });
      const labels = input.pads.downCodes(i).map((c) => padLabel(c, pad.family));
      this.drawKeyRow(r, cx, y + 30, labels, 'Aucun bouton enfoncé');
    });
  }

  private testBox(r: Renderer, title: string): number {
    const { ctx } = r;
    const box: Rect = { x: PANEL.x + 30, y: 300, w: PANEL.w - 60, h: 610 };
    ctx.fillStyle = 'rgba(11,13,20,0.96)';
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 16);
    ctx.fill();
    const cx = box.x + box.w / 2;
    drawOrnament(r, cx, 370, title);
    return cx;
  }

  private drawKeyRow(r: Renderer, cx: number, y: number, keys: string[], empty: string): void {
    if (!keys.length) {
      label(r, empty, cx, y + 42, { size: 26, weight: 700, align: 'center', color: THEME.dim });
      return;
    }
    const style = { h: 64, size: 26, minW: 64 };
    const widths = keys.map((k) => keyWidth(r, k, style));
    let x = cx - (widths.reduce((a, b) => a + b, 0) + 16 * (keys.length - 1)) / 2;
    keys.forEach((k, i) => {
      drawKey(r, x, y, k, { ...style, fill: BRAND.yellow, text: BRAND.outlineDark, shadow: BRAND.outline });
      x += widths[i]! + 16;
    });
  }
}
