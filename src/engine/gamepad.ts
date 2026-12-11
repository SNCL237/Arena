/**
 * Manettes (API Gamepad du navigateur). Les manettes PlayStation 4 (DualShock 4) et Xbox sont
 * reconnues et lues avec la disposition « standard » des navigateurs : mêmes numéros de boutons
 * pour toutes, seuls les noms affichés changent (× ○ □ △ ou A B X Y).
 *
 * Un bouton ou une direction de stick est désigné par un code texte :
 *   « B7 »  bouton n° 7 (gâchette droite)      « A1- »  axe 1 vers le négatif (stick gauche vers le haut)
 * Le jeu ne voit jamais ces codes : il passe par les actions de `Input`.
 */

export type PadFamily = 'playstation' | 'xbox' | 'generic';

export interface PadInfo {
  /** Indice donné par le navigateur. */
  index: number;
  id: string;
  family: PadFamily;
  /** Nom court à afficher (« Manette PS4 », « Manette Xbox »…). */
  name: string;
}

/** Boutons réservés aux menus : Share/View (8), Options/Menu (9), bouton central (16). */
export const PAD_RESERVED = new Set(['B8', 'B9', 'B16']);

/** Seuil d'un stick ou d'une gâchette pour compter comme « appuyé ». */
const AXIS_THRESHOLD = 0.5;
const TRIGGER_THRESHOLD = 0.35;

/** Famille d'une manette d'après son identifiant (fabricant Sony 054c, Microsoft 045e, ou nom). */
export function padFamily(id: string): PadFamily {
  const s = id.toLowerCase();
  if (s.includes('054c') || s.includes('dualshock') || s.includes('dualsense') || s.includes('playstation') || s.includes('wireless controller')) return 'playstation';
  if (s.includes('045e') || s.includes('xbox') || s.includes('xinput')) return 'xbox';
  return 'generic';
}

const FAMILY_NAME: Record<PadFamily, string> = { playstation: 'Manette PS4', xbox: 'Manette Xbox', generic: 'Manette' };

const PS_NAMES = ['×', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'];
const XBOX_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Xbox'];
const AXIS_NAMES = [
  ['Stick G ←', 'Stick G →'],
  ['Stick G ↑', 'Stick G ↓'],
  ['Stick D ←', 'Stick D →'],
  ['Stick D ↑', 'Stick D ↓'],
];

/** Nom affiché d'un code (« R2 », « RT », « Stick G ↑ »…), selon la famille de la manette. */
export function padLabel(code: string, family: PadFamily): string {
  const b = /^B(\d+)$/.exec(code);
  if (b) {
    const names = family === 'playstation' ? PS_NAMES : XBOX_NAMES;
    return names[Number(b[1])] ?? `Bouton ${b[1]}`;
  }
  const a = /^A(\d+)([+-])$/.exec(code);
  if (a) return AXIS_NAMES[Number(a[1])]?.[a[2] === '-' ? 0 : 1] ?? `Axe ${a[1]}${a[2]}`;
  return code;
}

/** Codes actifs d'une manette à un instant donné (fonction pure, testée). */
export function activeCodes(buttons: readonly { pressed: boolean; value: number }[], axes: readonly number[]): Set<string> {
  const out = new Set<string>();
  buttons.forEach((btn, i) => {
    // Les gâchettes (6, 7) sont analogiques : on prend la valeur, avec un seuil bas.
    const on = i === 6 || i === 7 ? btn.value > TRIGGER_THRESHOLD || btn.pressed : btn.pressed || btn.value > 0.5;
    if (on) out.add(`B${i}`);
  });
  axes.forEach((v, i) => {
    if (v <= -AXIS_THRESHOLD) out.add(`A${i}-`);
    else if (v >= AXIS_THRESHOLD) out.add(`A${i}+`);
  });
  return out;
}

/**
 * Lecture des manettes à chaque pas de jeu : `poll()` met à jour les boutons enfoncés et ceux
 * enfoncés depuis le pas précédent. Les manettes sont désignées par leur rang de branchement
 * (0 = première manette connectée), plus stable pour les joueurs que l'indice du navigateur.
 */
export class GamepadReader {
  private list: PadInfo[] = [];
  private down = new Map<number, Set<string>>();
  private pressed = new Map<number, Set<string>>();

  constructor(private source: () => readonly (Gamepad | null)[] = () => (navigator.getGamepads ? navigator.getGamepads() : [])) {}

  /** Manettes connectées, dans l'ordre de branchement. */
  get pads(): readonly PadInfo[] {
    return this.list;
  }

  poll(): void {
    let raw: readonly (Gamepad | null)[] = [];
    try {
      raw = this.source();
    } catch {
      raw = [];
    }
    const next: PadInfo[] = [];
    const seen = new Set<number>();
    for (const gp of raw) {
      if (!gp || !gp.connected) continue;
      seen.add(gp.index);
      next.push({ index: gp.index, id: gp.id, family: padFamily(gp.id), name: FAMILY_NAME[padFamily(gp.id)] });
      const now = activeCodes(gp.buttons, gp.axes);
      const before = this.down.get(gp.index) ?? new Set<string>();
      const fresh = new Set<string>();
      for (const c of now) if (!before.has(c)) fresh.add(c);
      this.down.set(gp.index, now);
      this.pressed.set(gp.index, fresh);
    }
    for (const i of [...this.down.keys()]) {
      if (!seen.has(i)) {
        this.down.delete(i);
        this.pressed.delete(i);
      }
    }
    next.sort((a, b) => a.index - b.index);
    this.list = next;
  }

  /** Manette au rang donné (ou null si elle n'est pas branchée). */
  pad(slot: number): PadInfo | null {
    return slot >= 0 ? (this.list[slot] ?? null) : null;
  }

  isDown(slot: number, code: string): boolean {
    const p = this.pad(slot);
    return !!p && !!this.down.get(p.index)?.has(code);
  }

  wasPressed(slot: number, code: string): boolean {
    const p = this.pad(slot);
    return !!p && !!this.pressed.get(p.index)?.has(code);
  }

  /** Codes maintenus sur une manette (test des boutons). */
  downCodes(slot: number): string[] {
    const p = this.pad(slot);
    return p ? [...(this.down.get(p.index) ?? [])] : [];
  }

  /** Codes enfoncés depuis le pas précédent sur une manette. */
  pressedCodes(slot: number): string[] {
    const p = this.pad(slot);
    return p ? [...(this.pressed.get(p.index) ?? [])] : [];
  }

  /** Un code enfoncé depuis le pas précédent, sur n'importe quelle manette. */
  anyPressed(code?: string): boolean {
    for (const s of this.pressed.values()) {
      if (code ? s.has(code) : s.size > 0) return true;
    }
    return false;
  }

  /** Un code maintenu sur n'importe quelle manette. */
  anyDown(code: string): boolean {
    for (const s of this.down.values()) if (s.has(code)) return true;
    return false;
  }

  /** Vibration courte, si la manette la permet (DualShock 4 et Xbox dans Chrome / Edge). */
  rumble(slot: number, strength = 0.5, ms = 120): void {
    const p = this.pad(slot);
    if (!p) return;
    try {
      const gp = this.source()[p.index] as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | null;
      void gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 })?.catch(() => undefined);
    } catch {
      /* vibration indisponible */
    }
  }
}
