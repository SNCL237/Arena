/**
 * Entrées : le jeu ne connaît que des ACTIONS (« gauche », « tirer »), jamais des touches.
 * Les touches sont repérées par leur position physique (KeyboardEvent.code), donc ZQSD sur un
 * clavier AZERTY et WASD sur un QWERTY sont la même case du clavier : la même disposition
 * convient aux deux, seul l'affichage change (voir `keyLabel`).
 */

export type Bindings<A extends string> = Record<A, string>;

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

  constructor(
    readonly actions: readonly A[],
    private defaults: Bindings<A>[],
    target: Window = window,
  ) {
    this.bindings = defaults.map((b) => ({ ...b }));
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
    return code !== undefined && this.down.has(code);
  }
  pressed(player: number, action: A): boolean {
    const code = this.bindings[player]?.[action];
    return code !== undefined && this.pressedThisTick.has(code);
  }
  released(player: number, action: A): boolean {
    const code = this.bindings[player]?.[action];
    return code !== undefined && this.releasedThisTick.has(code);
  }

  /** Axe -1 / 0 / 1 à partir de deux actions opposées. */
  axis(player: number, negative: A, positive: A): number {
    return (this.isDown(player, positive) ? 1 : 0) - (this.isDown(player, negative) ? 1 : 0);
  }

  /** Une touche a été enfoncée ou un clic fait pendant ce pas. */
  anyPressed(): boolean {
    return this.pressedThisTick.size > 0 || this.pointer.clicked;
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
    return this.captureCb !== null;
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
