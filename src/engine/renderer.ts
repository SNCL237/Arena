import { clamp } from './math';

export interface TextStyle {
  size?: number;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  weight?: string;
  alpha?: number;
  /** Famille de police (par défaut : police du système). */
  font?: string;
}

/**
 * Rendu 2D : résolution logique fixe, adaptée à toute taille de fenêtre (bandes si besoin),
 * caméra avec zoom léger et secousse d'écran, flash plein écran.
 */
export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  /** Zone logique affichée à l'écran, avec décalage et échelle courants. */
  scale = 1;
  offsetX = 0;
  offsetY = 0;
  private dpr = 1;

  camera = { x: 0, y: 0, zoom: 1 };
  private targetZoom = 1;
  private trauma = 0;
  private shakeX = 0;
  private shakeY = 0;
  private flashColor = '#fff';
  private flashAlpha = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly width: number,
    readonly height: number,
    private barColor = '#05060a',
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponible');
    this.ctx = ctx;
    this.camera.x = width / 2;
    this.camera.y = height / 2;
    this.fit();
    window.addEventListener('resize', () => this.fit());
  }

  private fit(): void {
    this.dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, this.canvas.clientWidth);
    const ch = Math.max(1, this.canvas.clientHeight);
    this.canvas.width = Math.round(cw * this.dpr);
    this.canvas.height = Math.round(ch * this.dpr);
    this.scale = Math.min(cw / this.width, ch / this.height);
    this.offsetX = (cw - this.width * this.scale) / 2;
    this.offsetY = (ch - this.height * this.scale) / 2;
  }

  /** Position dans la fenêtre (clientX, clientY) → coordonnées logiques du jeu. */
  toLogical(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.offsetX) / this.scale,
      y: (clientY - rect.top - this.offsetY) / this.scale,
    };
  }

  /** Secousse : `amount` entre 0 et 1, s'additionne puis s'estompe vite. */
  shake(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  /** Zoom léger vers la valeur donnée ; revient à 1 tout seul. */
  punch(zoom: number): void {
    this.camera.zoom = Math.max(this.camera.zoom, zoom);
  }

  flash(color: string, intensity: number): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, clamp(intensity, 0, 1));
  }

  /** Avance les effets de caméra, en temps réel (ils ne ralentissent pas avec le ralenti). */
  updateCamera(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const s = this.trauma * this.trauma * 14;
    this.shakeX = (Math.random() * 2 - 1) * s;
    this.shakeY = (Math.random() * 2 - 1) * s;
    this.camera.zoom += (this.targetZoom - this.camera.zoom) * Math.min(1, dt * 9);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 3.2);
  }

  /** Début d'image : efface, installe la zone logique et la découpe. */
  begin(): void {
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.barColor;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const k = this.dpr * this.scale;
    ctx.setTransform(k, 0, 0, k, this.offsetX * this.dpr, this.offsetY * this.dpr);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.width, this.height);
    ctx.clip();
  }

  /** Dessine dans le monde, avec la caméra (zoom, secousse). */
  world(fn: (ctx: CanvasRenderingContext2D) => void): void {
    const { ctx, camera } = this;
    ctx.save();
    ctx.translate(this.width / 2 + this.shakeX, this.height / 2 + this.shakeY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    fn(ctx);
    ctx.restore();
  }

  /** Fin d'image : flash éventuel, puis fin du découpage. */
  end(): void {
    const { ctx } = this;
    if (this.flashAlpha > 0.01) {
      ctx.globalAlpha = this.flashAlpha * 0.5;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  text(str: string, x: number, y: number, style: TextStyle = {}): void {
    const { ctx } = this;
    ctx.save();
    ctx.font = `${style.weight ?? '700'} ${style.size ?? 16}px ${style.font ?? 'system-ui, "Segoe UI", sans-serif'}`;
    ctx.textAlign = style.align ?? 'left';
    ctx.textBaseline = style.baseline ?? 'alphabetic';
    ctx.globalAlpha = style.alpha ?? 1;
    ctx.fillStyle = style.color ?? '#fff';
    ctx.fillText(str, x, y);
    ctx.restore();
  }
}
