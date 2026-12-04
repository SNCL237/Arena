import { clamp } from '../engine';

/** Réglages du joueur, conservés d'une visite à l'autre. */
export interface PlayerSettings {
  /** Volume général, de 0 à 1 par pas de 0,1. */
  volume: number;
  muted: boolean;
  /** Plein écran souhaité (rétabli au premier geste du joueur). */
  fullscreen: boolean;
}

export const DEFAULT_SETTINGS: PlayerSettings = { volume: 0.7, muted: false, fullscreen: false };

const KEY = 'arena.settings.v1';

/** Lit des réglages sauvegardés ; toute valeur absente ou invalide reprend sa valeur par défaut. */
export function parseSettings(raw: string | null): PlayerSettings {
  const out = { ...DEFAULT_SETTINGS };
  if (!raw) return out;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return out;
  }
  if (typeof data !== 'object' || data === null) return out;
  const d = data as Record<string, unknown>;
  if (typeof d['volume'] === 'number' && Number.isFinite(d['volume'])) {
    out.volume = Math.round(clamp(d['volume'], 0, 1) * 10) / 10;
  }
  if (typeof d['muted'] === 'boolean') out.muted = d['muted'];
  if (typeof d['fullscreen'] === 'boolean') out.fullscreen = d['fullscreen'];
  return out;
}

export class SettingsStore {
  data: PlayerSettings;

  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()) {
    this.data = parseSettings(this.read());
  }

  private read(): string | null {
    try {
      return this.storage?.getItem(KEY) ?? null;
    } catch {
      return null;
    }
  }

  save(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* stockage indisponible : les réglages durent le temps de la session */
    }
  }

  set<K extends keyof PlayerSettings>(key: K, value: PlayerSettings[K]): void {
    this.data[key] = value;
    this.save();
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// ───────────────────────────── Plein écran ─────────────────────────────

export const isFullscreen = (): boolean => document.fullscreenElement !== null;

/**
 * Passe en plein écran ou en sort. Doit suivre de peu un geste du joueur (touche, clic),
 * sinon le navigateur refuse. Renvoie un message d'erreur lisible, ou null si tout va bien.
 */
export async function setFullscreen(on: boolean): Promise<string | null> {
  try {
    if (on && !isFullscreen()) {
      if (!document.documentElement.requestFullscreen) return "Ce navigateur ne permet pas le plein écran.";
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } else if (!on && isFullscreen()) {
      await document.exitFullscreen();
    }
    return null;
  } catch {
    return on ? 'Le navigateur a refusé le plein écran (essayez F11).' : 'Impossible de quitter le plein écran.';
  }
}
