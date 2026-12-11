/**
 * Composition d'une partie : mode, nombre de joueurs, couleurs et niveau des bots.
 * Règle d'or : jamais deux joueurs de la même couleur.
 */
import { BOTS, type BotLevel, CFG, COMMANDOS, COMMANDO_ORDER, type CommandoColor, LOOKS, type PlayerLook, SLOT_SHAPES } from './config';

export type GameMode = 'solo' | 'multi';

/** Ce que l'écran de préparation transmet à la partie. */
export interface MatchSetup {
  mode: GameMode;
  /** 2, 3 ou 4 joueurs au total. */
  players: number;
  /** SOLO : couleur choisie par le joueur (ignorée en MULTIJOUEUR). */
  color: CommandoColor;
  /** Niveau commun à tous les bots. */
  level: BotLevel;
}

export interface Slot {
  /** Place 0 à 3 : forme, coin de la jauge et point d'apparition. */
  idx: number;
  kind: 'human' | 'bot';
  look: PlayerLook;
  /** Humain : dispositions de touches utilisables (SOLO : celles du joueur 1 ET du joueur 2). */
  keys: number[];
  level: BotLevel | null;
}

export const PLAYER_COUNTS: readonly number[] = [2, 3, 4];

/** Nombre d'humains selon le mode. */
export const humansIn = (mode: GameMode): number => (mode === 'solo' ? 1 : 2);

export const clampPlayers = (n: number): number => Math.max(CFG.match.minPlayers, Math.min(CFG.match.maxPlayers, Math.round(n) || 2));

/**
 * Couleurs des joueurs, dans l'ordre des places, sans doublon.
 * SOLO : la couleur choisie, puis les autres dans l'ordre. MULTIJOUEUR : J1 et J2 gardent
 * leurs couleurs habituelles, les bots prennent les couleurs restantes.
 */
export function assignColors(mode: GameMode, players: number, humanColor: CommandoColor): CommandoColor[] {
  const n = clampPlayers(players);
  const first: CommandoColor[] = mode === 'solo' ? [COMMANDO_ORDER.includes(humanColor) ? humanColor : 'bleu'] : [LOOKS[0]!.sprite, LOOKS[1]!.sprite];
  const rest = COMMANDO_ORDER.filter((c) => !first.includes(c));
  return [...first, ...rest].slice(0, n);
}

export function buildRoster(setup: MatchSetup): Slot[] {
  const n = clampPlayers(setup.players);
  const humans = humansIn(setup.mode);
  const colors = assignColors(setup.mode, n, setup.color);
  return colors.map((color, idx) => {
    const human = idx < humans;
    const name = human ? `Joueur ${idx + 1}` : `Bot ${idx - humans + 1}`;
    return {
      idx,
      kind: human ? 'human' : 'bot',
      look: { name, ...COMMANDOS[color], head: SLOT_SHAPES[idx]! },
      keys: human ? (setup.mode === 'solo' ? [0, 1] : [idx]) : [],
      level: human ? null : setup.level,
    };
  });
}

/** « HUMAIN » ou « BOT · DIFFICILE ». */
export function roleLabel(slot: Slot): string {
  return slot.kind === 'human' ? 'HUMAIN' : `BOT · ${BOTS[slot.level!].label}`;
}
