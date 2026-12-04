import type { AudioBank, Input, Renderer, Scene } from '../../engine';
import type { Action } from '../ctx';
import { type SettingsStore, setFullscreen } from '../settings';
import { ART, BRAND, type Nav, THEME, diamond, dim, drawCover, drawLogo, drawVersion, embers, label, measure, vignette } from '../ui';

export interface LoadState {
  done: boolean;
  /** 0 à 1. */
  progress: number;
  error: string | null;
}

export interface SplashDeps {
  input: Input<Action>;
  audio: AudioBank;
  nav: Nav;
  settings: SettingsStore;
  loading: () => LoadState;
}

const DURATION = 2.5;

/** Écran de démarrage : illustration de l'équipe et logo pendant le chargement, puis le menu. */
export class SplashScene implements Scene {
  private t = 0;
  private gestured = false;
  /** Moment où les illustrations sont arrivées (pour leur fondu). */
  private artT = -1;

  constructor(private d: SplashDeps) {}

  update(dt: number): void {
    this.t += dt;
    if (this.artT < 0 && ART.team) this.artT = this.t;
    const { input, settings, nav } = this.d;
    const any = input.anyPressed();
    if (any && !this.gestured) {
      // Premier geste : le son est débloqué (AudioBank) et le plein écran choisi est rétabli.
      this.gestured = true;
      if (settings.data.fullscreen) void setFullscreen(true);
    }
    const load = this.d.loading();
    if (load.done && !load.error && (this.t >= DURATION || (any && this.t > 0.35))) nav.go('menu');
  }

  render(r: Renderer): void {
    const { ctx } = r;
    const cx = r.width / 2;
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, r.width, r.height);
    if (this.artT >= 0) drawCover(r, ART.team, { alpha: Math.min(1, (this.t - this.artT) / 0.5) });
    dim(r, 0.45);
    vignette(r);
    embers(r, this.t, 60);

    // Logo qui « tombe » avec un léger rebond
    const k = Math.min(1, this.t / 0.6);
    const back = 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
    const scale = 1.3 - 0.3 * back;
    const lw = 1180;
    const ly = 190;
    const lh = lw * 0.385;
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 1.8);
    const g = ctx.createRadialGradient(cx, ly + lh / 2, 20, cx, ly + lh / 2, lw * 0.62);
    g.addColorStop(0, `rgba(255,154,26,${(0.22 + 0.1 * pulse) * k})`);
    g.addColorStop(1, 'rgba(255,154,26,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, ly + lh / 2, lw * 0.62, lh * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    drawLogo(r, cx, ly, lw, k, scale);

    const load = this.d.loading();
    if (load.error) {
      label(r, `Chargement impossible : ${load.error}`, cx, 900, { size: 28, weight: 800, color: THEME.danger, align: 'center' });
      label(r, 'Vérifiez votre connexion puis rechargez la page.', cx, 944, { size: 24, weight: 700, color: THEME.dim, align: 'center' });
    } else if (!load.done) {
      if (this.t > 0.6) {
        const w = 520;
        const x = cx - w / 2;
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.beginPath();
        ctx.roundRect(x, 957, w, 6, 3);
        ctx.fill();
        ctx.fillStyle = BRAND.yellow;
        ctx.beginPath();
        ctx.roundRect(x, 957, Math.max(6, w * load.progress), 6, 3);
        ctx.fill();
        label(r, `CHARGEMENT  ${Math.round(load.progress * 100)} %`, cx, 1000, { size: 20, weight: 800, color: THEME.dim, align: 'center', spacing: 2 });
      }
    } else if (this.t > 0.7) {
      const text = 'APPUYEZ SUR UNE TOUCHE';
      const a = 0.55 + 0.45 * Math.sin(this.t * 4);
      const half = measure(r, text, 34, 900, 4) / 2 + 36;
      ctx.save();
      ctx.globalAlpha = a;
      diamond(ctx, cx - half, 838, 9, BRAND.yellow);
      diamond(ctx, cx + half, 838, 9, BRAND.yellow);
      ctx.restore();
      label(r, text, cx, 850, { size: 34, weight: 900, align: 'center', spacing: 4, alpha: a });
    }
    drawVersion(r);
  }
}
