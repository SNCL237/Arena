import { clamp } from '../engine';
import { BOT_LEVELS, type BotLevel, COMMANDO_ORDER, type CommandoColor } from './config';
import { type GameMode, type MatchSetup, PLAYER_COUNTS } from './roster';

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

// ───────────────────────────── Préférences de partie ─────────────────────────────

/** Derniers choix de chaque mode, proposés par défaut la fois suivante. */
export interface MatchPrefs {
  solo: { players: number; color: CommandoColor; level: BotLevel };
  multi: { players: number; level: BotLevel };
}

export const DEFAULT_MATCH_PREFS: MatchPrefs = {
  solo: { players: 2, color: 'bleu', level: 'moyen' },
  multi: { players: 2, level: 'moyen' },
};

const MATCH_KEY = 'arena.match.v1';

const isPlayers = (v: unknown): v is number => typeof v === 'number' && PLAYER_COUNTS.includes(v);
const isColor = (v: unknown): v is CommandoColor => typeof v === 'string' && (COMMANDO_ORDER as readonly string[]).includes(v);
const isLevel = (v: unknown): v is BotLevel => typeof v === 'string' && (BOT_LEVELS as readonly string[]).includes(v);

/** Lit des préférences sauvegardées ; toute valeur absente ou invalide reprend sa valeur par défaut. */
export function parseMatchPrefs(raw: string | null): MatchPrefs {
  const out: MatchPrefs = { solo: { ...DEFAULT_MATCH_PREFS.solo }, multi: { ...DEFAULT_MATCH_PREFS.multi } };
  if (!raw) return out;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return out;
  }
  if (typeof data !== 'object' || data === null) return out;
  const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});
  const s = obj((data as Record<string, unknown>)['solo']);
  const m = obj((data as Record<string, unknown>)['multi']);
  if (isPlayers(s['players'])) out.solo.players = s['players'];
  if (isColor(s['color'])) out.solo.color = s['color'];
  if (isLevel(s['level'])) out.solo.level = s['level'];
  if (isPlayers(m['players'])) out.multi.players = m['players'];
  if (isLevel(m['level'])) out.multi.level = m['level'];
  return out;
}

export class MatchPrefsStore {
  data: MatchPrefs;

  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()) {
    let raw: string | null = null;
    try {
      raw = this.storage?.getItem(MATCH_KEY) ?? null;
    } catch {
      raw = null;
    }
    this.data = parseMatchPrefs(raw);
  }

  /** Réglages d'un mode, sous la forme attendue par la partie. */
  setup(mode: GameMode): MatchSetup {
    return mode === 'solo'
      ? { mode, players: this.data.solo.players, color: this.data.solo.color, level: this.data.solo.level }
      : { mode, players: this.data.multi.players, color: this.data.solo.color, level: this.data.multi.level };
  }

  /** Enregistre les choix d'un mode. */
  remember(setup: MatchSetup): void {
    if (setup.mode === 'solo') this.data.solo = { players: setup.players, color: setup.color, level: setup.level };
    else this.data.multi = { players: setup.players, level: setup.level };
    try {
      this.storage?.setItem(MATCH_KEY, JSON.stringify(this.data));
    } catch {
      /* stockage indisponible : les choix durent le temps de la session */
    }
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
