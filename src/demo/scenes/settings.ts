import { type ButtonState, type Rect, type Renderer, type Scene, drawPanel, stepValue, valueAt } from '../../engine';
import type { Shared } from '../ctx';
import { isFullscreen, setFullscreen } from '../settings';
import {
  BRAND,
  type HelpHit,
  OptionTabs,
  RowList,
  THEME,
  diamond,
  drawArenaSlider,
  drawArenaToggle,
  drawHelp,
  drawKey,
  drawOptionsFrame,
  drawOrnament,
  drawRowFocus,
  helpClicked,
  label,
  readUi,
} from '../ui';

const PANEL: Rect = { x: 460, y: 250, w: 1100, h: 500 };
const ROW_X = PANEL.x + 24;
const ROW_W = PANEL.w - 48;
/** Bord droit des valeurs et interrupteurs. */
const VALUE_RIGHT = PANEL.x + PANEL.w - 64;
const row = (cy: number): Rect => ({ x: ROW_X, y: cy - 36, w: ROW_W, h: 72 });
const TRACK = { x: 1060, w: 330 };

/** Réglages : volume, coupure du son, plein écran. Tout est sauvegardé. */
export class SettingsScene implements Scene {
  private time = 0;
  private message = '';
  private messageOk = true;
  private list: RowList;
  private tabs = new OptionTabs('settings');
  private help: HelpHit[] = [];

  constructor(private s: Shared) {
    const d = (): typeof s.settings.data => s.settings.data;
    this.list = new RowList(
      [
        {
          id: 'volume',
          label: 'Volume général',
          render: (r, rect, st) => {
            this.drawLabel(r, rect, 'Volume général', st);
            const cy = rect.y + rect.h / 2;
            drawArenaSlider(r, TRACK.x, cy, TRACK.w, d().muted ? 0 : d().volume, st.selected);
            const v = d().muted ? 'MUET' : `${Math.round(d().volume * 100)} %`;
            label(r, v, VALUE_RIGHT, cy + 11, { size: 30, weight: 900, align: 'right', color: st.selected ? BRAND.yellow : d().muted ? THEME.dim : THEME.text });
          },
        },
        {
          id: 'mute',
          label: 'Couper le son',
          render: (r, rect, st) => {
            this.drawLabel(r, rect, 'Couper le son', st);
            const cy = rect.y + rect.h / 2;
            drawKey(r, 1300, cy - 22, 'M');
            drawArenaToggle(r, VALUE_RIGHT - 72, cy, d().muted);
          },
        },
        {
          id: 'fullscreen',
          label: 'Plein écran',
          render: (r, rect, st) => {
            this.drawLabel(r, rect, 'Plein écran', st);
            drawArenaToggle(r, VALUE_RIGHT - 72, rect.y + rect.h / 2, isFullscreen());
          },
        },
      ],
      [row(400), row(482), row(654)],
    );
  }

  private drawLabel(r: Renderer, rect: Rect, text: string, st: ButtonState): void {
    if (st.selected) drawRowFocus(r, rect);
    label(r, text, rect.x + 60, rect.y + rect.h / 2 + 11, { size: 30, weight: 800, color: st.selected ? BRAND.yellow : THEME.text });
  }

  enter(): void {
    this.list.select('volume');
    this.message = '';
  }

  private say(text: string, ok: boolean): void {
    this.message = text;
    this.messageOk = ok;
  }

  private setVolume(v: number): void {
    const { settings, audio } = this.s;
    settings.set('volume', v);
    if (settings.data.muted && v > 0) settings.set('muted', false);
    audio.volume = settings.data.volume;
    audio.muted = settings.data.muted;
    audio.play('confirm'); // son de test, au nouveau volume
  }

  private toggleFullscreen(): void {
    const want = !isFullscreen();
    void setFullscreen(want).then((err) => {
      if (err) this.say(err, false);
      else this.say(want ? 'Plein écran activé (Échap pour en sortir).' : 'Plein écran désactivé.', true);
      this.s.settings.set('fullscreen', isFullscreen());
    });
  }

  update(dt: number): void {
    this.time += dt;
    const { audio, nav, settings, input } = this.s;
    if (nav.busy) return;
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
    const res = this.list.update(dt, ui);
    if (res.moved) audio.play('menu');
    const id = this.list.selected?.id;

    if (id === 'volume') {
      if (res.adjust) this.setVolume(stepValue(settings.data.muted ? 0 : settings.data.volume, res.adjust, 0, 1, 0.1));
      if (res.click) {
        const t = { x: TRACK.x, y: 0, w: TRACK.w, h: 0 };
        // Un clic sur la ligne règle le volume s'il tombe sur la piste (avec une marge).
        if (res.click.x >= t.x - 20 && res.click.x <= t.x + t.w + 20) this.setVolume(valueAt(res.click.x, t, 0, 1, 0.1));
      }
    } else if (id === 'mute' && (res.activated || res.adjust)) {
      settings.set('muted', !settings.data.muted);
      audio.muted = settings.data.muted;
      if (!audio.muted) audio.play('confirm');
      this.say(settings.data.muted ? 'Son coupé (touche M partout).' : 'Son rétabli.', true);
    } else if (id === 'fullscreen' && (res.activated || res.adjust)) {
      this.toggleFullscreen();
    }
  }

  render(r: Renderer): void {
    const { input } = this.s;
    drawOptionsFrame(r, this.time, this.tabs, input);
    drawPanel(r, PANEL, THEME);
    drawOrnament(r, r.width / 2, PANEL.y + 62, 'AUDIO');
    drawOrnament(r, r.width / 2, 572, 'AFFICHAGE');
    this.list.draw(r, THEME, this.time);

    const text = this.message || 'Réglages sauvegardés automatiquement';
    const col = this.message && !this.messageOk ? THEME.danger : THEME.dim;
    diamond(r.ctx, 80, 1040, 7, this.message && !this.messageOk ? THEME.danger : BRAND.yellow);
    label(r, text, 100, 1048, { size: 22, weight: 700, color: col });
    this.help = drawHelp(
      r,
      1018,
      [
        { keys: ['←', '→'], text: 'Régler' },
        { keys: ['↑', '↓'], text: 'Choisir' },
        { keys: ['Échap'], text: 'Retour', id: 'back' },
      ],
      { right: r.width - 96 },
      input.pointer,
    );
  }
}
