import type { Renderer } from './renderer';

export interface Scene {
  enter?(data?: unknown): void;
  exit?(): void;
  /** Pas de simulation de durée fixe `dt` (en secondes de jeu). */
  update(dt: number): void;
  /** `alpha` : avancement entre deux pas (0 à 1), pour lisser l'affichage. */
  render(r: Renderer, alpha: number): void;
}

export interface FrameStats {
  fps: number;
  updateMs: number;
  renderMs: number;
  steps: number;
}

/**
 * Noyau : boucle à pas de temps fixe (le jeu se comporte pareil sur un ordinateur lent ou rapide),
 * scènes, pause, ralenti et arrêt sur image (« hit-stop »).
 */
export class Game {
  readonly step: number;
  timeScale = 1;
  paused = false;
  readonly stats: FrameStats = { fps: 0, updateMs: 0, renderMs: 0, steps: 0 };

  private scenes = new Map<string, Scene>();
  private current: Scene | null = null;
  private currentName = '';
  private pendingSwitch: { name: string; data?: unknown } | null = null;
  private acc = 0;
  private last = 0;
  private running = false;
  private freezeLeft = 0;
  private slowLeft = 0;
  private slowScale = 1;
  private tickHooks: Array<() => void> = [];
  private frameHooks: Array<(dt: number) => void> = [];
  private postRenderHooks: Array<(r: Renderer) => void> = [];
  private fpsSmooth = 60;

  constructor(
    readonly renderer: Renderer,
    hz = 60,
  ) {
    this.step = 1 / hz;
  }

  register(name: string, scene: Scene): this {
    this.scenes.set(name, scene);
    return this;
  }

  get scene(): string {
    return this.currentName;
  }

  /** Changement de scène effectif au prochain pas, jamais en pleine mise à jour. */
  switchTo(name: string, data?: unknown): void {
    if (!this.scenes.has(name)) throw new Error(`Scène inconnue : ${name}`);
    this.pendingSwitch = { name, data };
  }

  /** Appelé après chaque pas de simulation (vider les entrées, nettoyer le monde...). */
  onTick(fn: () => void): void {
    this.tickHooks.push(fn);
  }

  /** Appelé à chaque image affichée, avec le temps réel écoulé. */
  onFrame(fn: (dt: number) => void): void {
    this.frameHooks.push(fn);
  }

  /** Dessiné par-dessus chaque image, après la scène (fondus, curseur, débogage…). */
  onPostRender(fn: (r: Renderer) => void): void {
    this.postRenderHooks.push(fn);
  }

  /** Fige la simulation quelques instants (impact fort). Temps réel, en secondes. */
  hitStop(seconds: number): void {
    this.freezeLeft = Math.max(this.freezeLeft, seconds);
  }

  /** Ralenti temporaire : `scale` < 1 pendant `seconds` secondes réelles. */
  slowMo(scale: number, seconds: number): void {
    this.slowScale = scale;
    this.slowLeft = seconds;
  }

  start(initial: string, data?: unknown): void {
    this.switchTo(initial, data);
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  private applySwitch(): void {
    if (!this.pendingSwitch) return;
    const { name, data } = this.pendingSwitch;
    this.pendingSwitch = null;
    this.current?.exit?.();
    this.current = this.scenes.get(name)!;
    this.currentName = name;
    this.current.enter?.(data);
  }

  private frame(now: number): void {
    if (!this.running) return;
    // On borne le temps écoulé : onglet en arrière-plan ou pause du débogueur ne doivent pas
    // provoquer une rafale de pas.
    const real = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.fpsSmooth += (1 / Math.max(real, 1e-6) - this.fpsSmooth) * 0.05;
    this.stats.fps = this.fpsSmooth;

    for (const h of this.frameHooks) h(real);
    this.renderer.updateCamera(real);

    this.applySwitch();

    let scale = this.timeScale;
    if (this.slowLeft > 0) {
      this.slowLeft -= real;
      scale *= this.slowScale;
    }

    const t0 = performance.now();
    let steps = 0;
    if (this.freezeLeft > 0) {
      this.freezeLeft -= real;
    } else if (!this.paused && this.current) {
      this.acc += real;
      while (this.acc >= this.step && steps < 6) {
        this.current.update(this.step * scale);
        for (const h of this.tickHooks) h();
        this.acc -= this.step;
        steps++;
        this.applySwitch();
      }
      if (steps === 6) this.acc = 0; // trop de retard : on abandonne le rattrapage
    } else {
      // En pause on vide quand même les entrées pour que les menus voient les appuis.
      for (const h of this.tickHooks) h();
    }
    const t1 = performance.now();

    this.renderer.begin();
    this.current?.render(this.renderer, this.acc / this.step);
    for (const h of this.postRenderHooks) h(this.renderer);
    this.renderer.end();
    const t2 = performance.now();

    this.stats.updateMs += (t1 - t0 - this.stats.updateMs) * 0.1;
    this.stats.renderMs += (t2 - t1 - this.stats.renderMs) * 0.1;
    this.stats.steps = steps;

    requestAnimationFrame((t) => this.frame(t));
  }

  stop(): void {
    this.running = false;
  }
}
