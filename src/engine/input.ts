/**
 * Entrées : le jeu ne connaît que des ACTIONS (« gauche », « tirer »), jamais des touches.
 * Les touches sont repérées par leur position physique (KeyboardEvent.code), donc ZQSD sur un
 * clavier AZERTY et WASD sur un QWERTY sont la même case du clavier : la même disposition
 * convient aux deux, seul l'affichage change (voir `keyLabel`).
 */

import { GamepadReader, PAD_RESERVED, type PadFamily, type PadInfo, padLabel } from './gamepad';

export type Bindings<A extends string> = Record<A, string>;

/** Manettes : commandes par défaut de chaque joueur, et entrées de secours (ex. croix directionnelle). */
export interface PadOptions<A extends string> {
  defaults: Bindings<A>[];
  /** Codes qui déclenchent aussi une action tant qu'ils ne sont pas pris par une autre action du joueur. */
  alternates?: Partial<Record<A, string[]>>;
  /** Lecteur de manettes (remplaçable dans les tests). */
  reader?: GamepadReader;
}

/** Intentions de menu venant des manettes (n'importe quelle manette branchée). */
export interface PadMenu {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
  start: boolean;
  prevTab: boolean;
  nextTab: boolean;
}

const NO_MENU: PadMenu = { up: false, down: false, left: false, right: false, confirm: false, back: false, start: false, prevTab: false, nextTab: false };
const PAD_STORAGE_KEY = 'arena.pad.v1';
/** Répétition des directions maintenues dans les menus (en pas de jeu à 60 par seconde). */
const REPEAT_DELAY = 24;
const REPEAT_EVERY = 8;

export type RebindResult = { ok: true } | { ok: false; reason: string };

const STORAGE_KEY = 'arena.bindings.v1';

/** Touches réservées au système ou aux menus : on ne les laisse pas aux joueurs. */
const RESERVED = new Set(['Escape', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F11', 'F12', 'Tab']);

const FALLBACK_NAMES: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Enter: 'Entrée',
  NumpadEnter: 'Entrée (pavé)',
  ShiftLeft: 'Maj gauche',
  ShiftRight: 'Maj droite',
  ControlLeft: 'Ctrl gauche',
  ControlRight: 'Ctrl droite',
  AltLeft: 'Alt gauche',
  AltRight: 'Alt droite',
  Space: 'Espace',
  Backspace: 'Retour',
};

/** État de la souris (ou du doigt), en coordonnées logiques de l'écran. */
export interface PointerState {
  x: number;
  y: number;
  down: boolean;
  /** Vrai pendant le pas qui suit un clic (bouton relâché sur place). */
  clicked: boolean;
  /** Vrai pendant le pas qui suit un déplacement. */
  moved: boolean;
  /** Défilement cumulé depuis le dernier pas (positif = vers le bas). */
  wheel: number;
  /** Le pointeur a été utilisé au moins une fois. */
  active: boolean;
}

export class Input<A extends string> {
  readonly pointer: PointerState = { x: -1, y: -1, down: false, clicked: false, moved: false, wheel: 0, active: false };
  private down = new Set<string>();
  private pressedThisTick = new Set<string>();
  private releasedThisTick = new Set<string>();
  private bindings: Bindings<A>[];
  private captureCb: ((code: string) => void) | null = null;
  private layout: Map<string, string> | null = null;
  /** Manettes. */
  readonly pads: GamepadReader;
  private padDefaults: Bindings<A>[];
  private padBindings: Bindings<A>[];
  private padAlternates: Partial<Record<A, string[]>>;
  /** Manette de chaque joueur : rang de branchement (0 = première), ou -1 pour aucune. */
  private padSlots: number[];
  private padCapture: { player: number; cb: (code: string | null) => void } | null = null;
  private menu: PadMenu = { ...NO_MENU };
  private held: Record<'up' | 'down' | 'left' | 'right', number> = { up: 0, down: 0, left: 0, right: 0 };

  constructor(
    readonly actions: readonly A[],
    private defaults: Bindings<A>[],
    target: Window = window,
    pad?: PadOptions<A>,
  ) {
    this.bindings = defaults.map((b) => ({ ...b }));
    this.pads = pad?.reader ?? new GamepadReader();
    this.padDefaults = pad?.defaults ?? [];
    this.padBindings = this.padDefaults.map((b) => ({ ...b }));
    this.padAlternates = pad?.alternates ?? {};
    this.padSlots = defaults.map((_, i) => i);
    target.addEventListener('keydown', (e) => this.onKeyDown(e));
    target.addEventListener('keyup', (e) => this.onKeyUp(e));
    target.addEventListener('blur', () => this.down.clear());
    try {
      const kb = (navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
      kb?.getLayoutMap?.().then((m) => (this.layout = m)).catch(() => undefined);
    } catch {
      /* API indisponible (cadre isolé) : on garde les noms de touches par défaut */
    }
    target.addEventListener('pointerdown', () => window.focus?.());
  }

  get playerCount(): number {
    return this.bindings.length;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.padCapture) {
      // Pendant l'attente d'un bouton de manette, Échap annule.
      if (e.code === 'Escape') {
        e.preventDefault();
        const c = this.padCapture;
        this.padCapture = null;
        c.cb(null);
      }
      return;
    }
    if (this.captureCb) {
      e.preventDefault();
      if (!e.repeat) {
        const cb = this.captureCb;
        this.captureCb = null;
        cb(e.code);
      }
      return;
    }
    if (this.isGameKey(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (!this.down.has(e.code)) this.pressedThisTick.add(e.code);
    this.down.add(e.code);
  }

  private onKeyUp(e: KeyboardEvent): void {
    if (this.isGameKey(e.code)) e.preventDefault();
    this.down.delete(e.code);
    this.releasedThisTick.add(e.code);
  }

  private isGameKey(code: string): boolean {
    for (const b of this.bindings) for (const a of this.actions) if (b[a] === code) return true;
    return code === 'Escape' || code === 'Tab' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'Space';
  }

  /** À appeler à la fin de chaque pas de simulation. */
  endTick(): void {
    this.pressedThisTick.clear();
    this.releasedThisTick.clear();
    this.pointer.clicked = false;
    this.pointer.moved = false;
    this.pointer.wheel = 0;
  }

  /** Lit les manettes pour le pas suivant (à appeler juste après `endTick`). */
  poll(): void {
    this.pads.poll();
    if (this.padCapture) {
      const { player, cb } = this.padCapture;
      const code = this.pads.pressedCodes(this.padSlots[player] ?? -1)[0];
      if (code) {
        this.padCapture = null;
        cb(code);
      }
      this.menu = { ...NO_MENU };
      return;
    }
    const p = this.pads;
    const dir = (name: 'up' | 'down' | 'left' | 'right', codes: string[]): boolean => {
      const down = codes.some((c) => p.anyDown(c));
      if (!down) {
        this.held[name] = 0;
        return false;
      }
      const t = ++this.held[name];
      return t === 1 || (t > REPEAT_DELAY && (t - REPEAT_DELAY) % REPEAT_EVERY === 0);
    };
    this.menu = {
      up: dir('up', ['B12', 'A1-']),
      down: dir('down', ['B13', 'A1+']),
      left: dir('left', ['B14', 'A0-']),
      right: dir('right', ['B15', 'A0+']),
      confirm: p.anyPressed('B0'),
      back: p.anyPressed('B1'),
      start: p.anyPressed('B9'),
      prevTab: p.anyPressed('B4'),
      nextTab: p.anyPressed('B5'),
    };
  }

  /** Navigation des menus à la manette (D-pad ou stick gauche, A/× valider, B/○ retour…). */
  padMenu(): PadMenu {
    return this.menu;
  }

  /**
   * Branche la souris sur un élément. `toLogical` convertit une position de la fenêtre
   * en coordonnées logiques du jeu.
   */
  attachPointer(el: HTMLElement, toLogical: (clientX: number, clientY: number) => { x: number; y: number }): void {
    const p = this.pointer;
    const move = (e: PointerEvent): void => {
      const q = toLogical(e.clientX, e.clientY);
      if (q.x !== p.x || q.y !== p.y) p.moved = true;
      p.x = q.x;
      p.y = q.y;
      p.active = true;
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', (e) => {
      move(e);
      p.down = true;
    });
    window.addEventListener('pointerup', (e) => {
      if (p.down && e.target === el) {
        move(e);
        p.clicked = true;
      }
      p.down = false;
    });
    el.addEventListener('pointerleave', () => {
      p.x = -1;
      p.y = -1;
    });
    el.addEventListener('wheel', (e) => {
      p.wheel += e.deltaY;
      e.preventDefault();
    }, { passive: false });
  }

  isDown(player: number, action: A): boolean {
    const code = this.bindings[player]?.[action];
    return (code !== undefined && this.down.has(code)) || this.padCodes(player, action).some((c) => this.pads.isDown(this.padSlots[player]!, c));
  }
  pressed(player: number, action: A): boolean {
    const code = this.bindings[player]?.[action];
    return (code !== undefined && this.pressedThisTick.has(code)) || this.padCodes(player, action).some((c) => this.pads.wasPressed(this.padSlots[player]!, c));
  }

  /** Codes de manette qui déclenchent une action : la commande choisie, plus les entrées de secours libres. */
  private padCodes(player: number, action: A): string[] {
    const b = this.padBindings[player];
    if (!b || (this.padSlots[player] ?? -1) < 0) return [];
    const out = [b[action]];
    for (const alt of this.padAlternates[action] ?? []) {
      if (!this.actions.some((a) => a !== action && b[a] === alt)) out.push(alt);
    }
    return out;
  }
  released(player: number, action: A): boolean {
    const code = this.bindings[player]?.[action];
    return code !== undefined && this.releasedThisTick.has(code);
  }

  /** Axe -1 / 0 / 1 à partir de deux actions opposées. */
  axis(player: number, negative: A, positive: A): number {
    return (this.isDown(player, positive) ? 1 : 0) - (this.isDown(player, negative) ? 1 : 0);
  }

  /** Une touche, un bouton de manette ou un clic pendant ce pas. */
  anyPressed(): boolean {
    return this.pressedThisTick.size > 0 || this.pointer.clicked || this.pads.anyPressed();
  }

  /** Accès brut pour les menus (navigation, confirmation). */
  rawPressed(code: string): boolean {
    return this.pressedThisTick.has(code);
  }
  rawDown(code: string): boolean {
    return this.down.has(code);
  }

  /** Touches physiquement enfoncées : sert au test de rollover (appuis simultanés perdus). */
  heldKeys(): string[] {
    return [...this.down];
  }

  getBindings(player: number): Readonly<Bindings<A>> {
    return this.bindings[player]!;
  }

  /** Attend la prochaine touche pressée, sans qu'elle déclenche d'action. */
  captureNextKey(cb: (code: string) => void): void {
    this.captureCb = cb;
  }
  cancelCapture(): void {
    this.captureCb = null;
  }
  get capturing(): boolean {
    return this.captureCb !== null || this.padCapture !== null;
  }

  // ───────────── Manettes : réglages ─────────────

  /** Manette du joueur (ou null s'il n'en a pas, ou si elle n'est pas branchée). */
  padOf(player: number): PadInfo | null {
    return this.pads.pad(this.padSlots[player] ?? -1);
  }
  /** Rang de la manette choisie par le joueur (-1 : aucune). */
  padSlot(player: number): number {
    return this.padSlots[player] ?? -1;
  }
  /** Passe à la manette suivante pour ce joueur : 1re, 2e… puis aucune. */
  cyclePadSlot(player: number): void {
    const n = Math.max(2, this.pads.pads.length);
    const cur = this.padSlots[player] ?? -1;
    this.padSlots[player] = cur + 1 >= n ? -1 : cur + 1;
    this.savePads();
  }
  getPadBindings(player: number): Readonly<Bindings<A>> {
    return this.padBindings[player]!;
  }
  /** Nom d'un bouton pour la manette de ce joueur (× ou A, R2 ou RT…). */
  padLabel(player: number, code: string): string {
    const family: PadFamily = this.padOf(player)?.family ?? 'xbox';
    return padLabel(code, family);
  }
  /** Attend le prochain bouton (ou direction de stick) sur la manette du joueur ; Échap annule (null). */
  captureNextPad(player: number, cb: (code: string | null) => void): void {
    this.padCapture = { player, cb };
  }
  cancelPadCapture(): void {
    this.padCapture = null;
  }
  /** Réaffecte une action de la manette. Refuse les boutons des menus et les doublons du joueur. */
  rebindPad(player: number, action: A, code: string, names: Partial<Record<A, string>> = {}): RebindResult {
    const b = this.padBindings[player];
    if (!b) return { ok: false, reason: 'Pas de manette pour ce joueur.' };
    if (PAD_RESERVED.has(code)) {
      return { ok: false, reason: `${this.padLabel(player, code)} sert aux menus et à la pause, choisissez un autre bouton.` };
    }
    for (const a of this.actions) {
      if (a !== action && b[a] === code) {
        return { ok: false, reason: `${this.padLabel(player, code)} est déjà pris (« ${names[a] ?? a} »).` };
      }
    }
    b[action] = code;
    this.savePads();
    return { ok: true };
  }
  resetPadBindings(): void {
    this.padBindings = this.padDefaults.map((b) => ({ ...b }));
    this.savePads();
  }

  private savePads(): void {
    try {
      localStorage.setItem(PAD_STORAGE_KEY, JSON.stringify({ bindings: this.padBindings, slots: this.padSlots }));
    } catch {
      /* stockage indisponible */
    }
  }

  /** Réaffecte une action. Refuse les doublons et les touches réservées, en disant pourquoi. */
  rebind(player: number, action: A, code: string, names: Partial<Record<A, string>> = {}): RebindResult {
    if (RESERVED.has(code)) {
      return { ok: false, reason: `${this.keyLabel(code)} est réservée au système, choisissez une autre touche.` };
    }
    for (let p = 0; p < this.bindings.length; p++) {
      for (const a of this.actions) {
        if (p === player && a === action) continue;
        if (this.bindings[p]![a] === code) {
          const who = p === player ? 'la même personne' : `le joueur ${p + 1}`;
          const act = names[a] ?? a;
          return { ok: false, reason: `${this.keyLabel(code)} est déjà prise par ${who} (« ${act} »).` };
        }
      }
    }
    this.bindings[player]![action] = code;
    this.save();
    return { ok: true };
  }

  resetBindings(): void {
    this.bindings = this.defaults.map((b) => ({ ...b }));
    this.save();
  }

  /** Nom lisible de la touche, selon la disposition réelle du clavier quand le navigateur la donne. */
  keyLabel(code: string): string {
    const fb = FALLBACK_NAMES[code];
    if (fb) return fb;
    const mapped = this.layout?.get(code);
    if (mapped) return mapped.toUpperCase();
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    return code;
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.bindings));
    } catch {
      /* stockage indisponible : les réglages ne persisteront pas */
    }
  }

  /** Recharge les réglages sauvegardés ; ignore tout ce qui est invalide. */
  load(): void {
    this.loadPads();
    this.loadKeys();
  }

  private loadPads(): void {
    try {
      const raw = localStorage.getItem(PAD_STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as { bindings?: Partial<Bindings<A>>[]; slots?: number[] };
      if (Array.isArray(data.slots) && data.slots.length === this.padSlots.length && data.slots.every((n) => Number.isInteger(n) && n >= -1 && n < 8)) {
        this.padSlots = [...data.slots];
      }
      if (!Array.isArray(data.bindings) || data.bindings.length !== this.padBindings.length) return;
      const next = this.padDefaults.map((d, i) => {
        const merged = { ...d };
        for (const a of this.actions) {
          const v = data.bindings?.[i]?.[a];
          if (typeof v === 'string' && /^(B\d+|A\d+[+-])$/.test(v) && !PAD_RESERVED.has(v)) merged[a] = v;
        }
        return merged;
      });
      // Chaque joueur a sa manette : pas de doublon à l'intérieur d'un même joueur.
      if (next.every((b) => new Set(this.actions.map((a) => b[a])).size === this.actions.length)) this.padBindings = next;
    } catch {
      /* réglages corrompus : valeurs par défaut */
    }
  }

  private loadKeys(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as Partial<Bindings<A>>[];
      if (!Array.isArray(data) || data.length !== this.bindings.length) return;
      const next = this.defaults.map((d, i) => {
        const merged = { ...d };
        for (const a of this.actions) {
          const v = data[i]?.[a];
          if (typeof v === 'string' && v.length > 0) merged[a] = v;
        }
        return merged;
      });
      // On n'accepte l'ensemble que s'il ne contient aucun doublon.
      const seen = new Set<string>();
      for (const b of next) for (const a of this.actions) {
        if (seen.has(b[a])) return;
        seen.add(b[a]);
      }
      this.bindings = next;
    } catch {
      /* réglages corrompus : on garde les valeurs par défaut */
    }
  }
}
