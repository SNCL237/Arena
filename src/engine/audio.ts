export interface SoundRecipe {
  wave?: OscillatorType;
  /** Fréquence de départ et de fin (Hz) : le glissement donne le caractère du son. */
  from: number;
  to?: number;
  duration: number;
  volume?: number;
  /** Mélange de bruit blanc (0 à 1), pour explosions et impacts. */
  noise?: number;
  /** Variation aléatoire de hauteur, en proportion (0,08 = ±8 %), contre l'effet de répétition. */
  jitter?: number;
}

/** Réglages d'un son lu depuis un fichier. */
export interface SampleOptions {
  volume?: number;
  /** Début de la partie utile du fichier (s) : saute un silence au début. */
  offset?: number;
  /** Durée jouée (s) ; par défaut jusqu'à la fin du fichier. */
  duration?: number;
  /** Fondu de fin (s), pour couper un son long proprement. */
  fadeOut?: number;
  /** Variation aléatoire de hauteur (0,03 = ±3 %). */
  jitter?: number;
}

/**
 * Sons du jeu : fabriqués par le navigateur à partir d'ondes simples (`define`), ou lus depuis
 * un fichier (`load`). Un son chargé depuis un fichier remplace la recette du même nom.
 */
export class AudioBank {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private recipes = new Map<string, SoundRecipe>();
  private samples = new Map<string, { buffer: AudioBuffer } & Required<SampleOptions>>();
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; name: string }>();
  private noiseBuf: AudioBuffer | null = null;
  volume = 0.5;
  muted = false;

  constructor() {
    // Les navigateurs exigent un geste du joueur avant de produire du son.
    const unlock = (): void => {
      this.ensure();
      void this.ctx?.resume();
    };
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
  }

  define(name: string, recipe: SoundRecipe): void {
    this.recipes.set(name, recipe);
  }

  /**
   * Charge un son depuis un fichier (wav, mp3, ogg). En cas d'échec, la recette du même nom
   * reste utilisée : le jeu ne devient jamais muet à cause d'un fichier manquant.
   */
  async load(name: string, url: string, opts: SampleOptions = {}): Promise<boolean> {
    const ctx = this.ensure();
    if (!ctx) return false;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
      this.samples.set(name, {
        buffer,
        volume: opts.volume ?? 1,
        offset: opts.offset ?? 0,
        duration: opts.duration ?? buffer.duration - (opts.offset ?? 0),
        fadeOut: opts.fadeOut ?? 0,
        jitter: opts.jitter ?? 0.03,
      });
      return true;
    } catch {
      return false;
    }
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return this.ctx;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  play(name: string, pitch = 1): void {
    const sample = this.samples.get(name);
    if (sample) {
      this.playSample(sample, pitch);
      return;
    }
    const r = this.recipes.get(name);
    const ctx = this.ctx;
    if (!r || !ctx || !this.master || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const jit = 1 + (Math.random() * 2 - 1) * (r.jitter ?? 0.06);
    const f0 = r.from * jit * pitch;
    const f1 = (r.to ?? r.from) * jit * pitch;
    const vol = (r.volume ?? 0.3) * this.volume;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + r.duration);
    gain.connect(this.master);

    const tonal = 1 - (r.noise ?? 0);
    if (tonal > 0) {
      const osc = ctx.createOscillator();
      osc.type = r.wave ?? 'square';
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + r.duration);
      const g = ctx.createGain();
      g.gain.value = tonal;
      osc.connect(g).connect(gain);
      osc.start(now);
      osc.stop(now + r.duration + 0.02);
    }
    if (r.noise && this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(200, f0 * 4), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, f1 * 2), now + r.duration);
      const g = ctx.createGain();
      g.gain.value = r.noise;
      src.connect(filter).connect(g).connect(gain);
      src.start(now);
      src.stop(now + r.duration + 0.02);
    }
  }

  private playSample(s: { buffer: AudioBuffer } & Required<SampleOptions>, pitch: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    // Légère variation de hauteur, contre l'effet de répétition.
    const rate = pitch * (1 + (Math.random() * 2 - 1) * s.jitter);
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    const vol = s.volume * this.volume;
    g.gain.setValueAtTime(vol, now);
    const length = s.duration / rate;
    if (s.fadeOut > 0) {
      g.gain.setValueAtTime(vol, now + Math.max(0, length - s.fadeOut));
      g.gain.linearRampToValueAtTime(0.0001, now + length);
    }
    src.connect(g).connect(this.master);
    src.start(now, s.offset, s.duration);
  }

  /**
   * Son en boucle identifié par `key` (ex. les pas d'un joueur) : `on` le lance ou l'arrête
   * (avec un court fondu), `rate` règle la vitesse. À appeler à chaque pas de jeu.
   * La boucle couvre la partie du fichier choisie par `offset` et `duration`.
   */
  loop(key: string, name: string, on: boolean, rate = 1): void {
    const ctx = this.ctx;
    const cur = this.loops.get(key);
    const want = on && !this.muted && !!ctx && ctx.state === 'running' && !!this.master;
    if (!want) {
      if (cur) this.stopLoop(key);
      return;
    }
    const s = this.samples.get(name);
    if (!s || !ctx || !this.master) return;
    if (cur && cur.name === name) {
      cur.src.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.05);
      cur.gain.gain.setTargetAtTime(s.volume * this.volume, ctx.currentTime, 0.05);
      return;
    }
    if (cur) this.stopLoop(key);
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    src.loop = true;
    src.loopStart = s.offset;
    src.loopEnd = s.offset + s.duration;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.setTargetAtTime(s.volume * this.volume, ctx.currentTime, 0.04);
    src.connect(gain).connect(this.master);
    src.start(ctx.currentTime, s.offset);
    this.loops.set(key, { src, gain, name });
  }

  /** Arrête toutes les boucles (fin de partie, pause, changement d'écran). */
  stopLoops(): void {
    for (const key of [...this.loops.keys()]) this.stopLoop(key);
  }

  private stopLoop(key: string): void {
    const cur = this.loops.get(key);
    if (!cur) return;
    this.loops.delete(key);
    const t = this.ctx?.currentTime ?? 0;
    cur.gain.gain.setTargetAtTime(0.0001, t, 0.05);
    cur.src.stop(t + 0.25);
  }
}

/**
 * Musique de fond : listes de lecture lues en boucle (morceaux mélangés), fondu en changeant
 * de liste. Les fichiers sont lus en continu (pas chargés en entier). Volume et coupure
 * suivent `volume` × `level` et `muted`, à régler à chaque image via `update`.
 *
 * Un seul lecteur audio sert pour tous les morceaux : les navigateurs limitent le nombre de
 * lecteurs par page, et en recréer sans cesse finit par couper tout le son.
 */
export class MusicPlayer {
  private playlists = new Map<string, string[]>();
  private el: HTMLAudioElement | null = null;
  private current: string | null = null;
  private queue: string[] = [];
  /** Un morceau est chargé et doit jouer. */
  private active = false;
  /** Fondu : 0 → 1 à l'entrée, 1 → 0 à la sortie. */
  private fade = 0;
  private fadingOut: { next: string | null } | null = null;
  private suspended = false;
  /** Erreurs de lecture d'affilée : au-delà du nombre de morceaux, on arrête d'essayer. */
  private errors = 0;
  /** Volume de la musique par rapport aux effets. */
  level = 0.45;

  constructor(private fadeTime = 1.2) {}

  define(name: string, urls: string[]): void {
    this.playlists.set(name, urls);
  }

  /** Change de liste (fondu). Sans effet si cette liste joue déjà ou va jouer. */
  play(name: string | null): void {
    if (this.fadingOut) {
      this.fadingOut.next = name;
      return;
    }
    if (name === this.current) return;
    if (!this.active) {
      this.start(name);
      return;
    }
    this.fadingOut = { next: name };
  }

  /** Pause quand la page est cachée, reprise ensuite. */
  setSuspended(s: boolean): void {
    this.suspended = s;
    if (!this.el || !this.active) return;
    if (s) this.el.pause();
    else this.resume();
  }

  update(dt: number, volume: number, muted: boolean): void {
    if (!this.el || !this.active) return;
    if (this.fadingOut) {
      this.fade = Math.max(0, this.fade - dt / this.fadeTime);
      if (this.fade <= 0) {
        const next = this.fadingOut.next;
        this.fadingOut = null;
        this.stop();
        if (next !== this.current || !this.active) this.start(next);
        return;
      }
    } else this.fade = Math.min(1, this.fade + dt / this.fadeTime);
    this.el.volume = Math.max(0, Math.min(1, volume * this.level * this.fade));
    this.el.muted = muted;
    // Le navigateur refuse la lecture avant le premier geste du joueur : on réessaie.
    if (this.el.paused && !this.suspended) this.resume();
  }

  private player(): HTMLAudioElement {
    if (this.el) return this.el;
    const el = new Audio();
    el.preload = 'auto';
    el.addEventListener('ended', () => {
      if (this.active) this.next();
    });
    el.addEventListener('playing', () => (this.errors = 0));
    el.addEventListener('error', () => {
      // Ignore les erreurs d'un lecteur qu'on vient d'arrêter (source vidée).
      if (!this.active || !el.getAttribute('src')) return;
      const list = this.current ? this.playlists.get(this.current) : undefined;
      if (++this.errors > (list?.length ?? 0)) {
        this.stop();
        return;
      }
      this.next();
    });
    this.el = el;
    return el;
  }

  private resume(): void {
    if (!this.el || !this.active) return;
    void this.el.play().catch(() => undefined);
  }

  private start(name: string | null): void {
    this.current = name;
    this.fade = 0;
    this.queue = [];
    this.errors = 0;
    if (name) this.next();
  }

  private next(): void {
    const list = this.current ? this.playlists.get(this.current) : undefined;
    if (!list || list.length === 0) return;
    if (this.queue.length === 0) this.queue = shuffle(list);
    const el = this.player();
    el.src = this.queue.shift()!;
    this.active = true;
    if (!this.suspended) this.resume();
  }

  private stop(): void {
    this.active = false;
    if (!this.el) return;
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
  }
}

function shuffle<T>(a: readonly T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
