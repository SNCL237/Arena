/** Toutes les valeurs d'équilibrage au même endroit, à ajuster pendant les tests. */
export const CFG = {
  /** Écran logique : l'arène (monde de 2000 × 1120 px) l'occupe en entier, jauges par-dessus. */
  screen: { w: 2020, h: 1120 },
  /** Taille d'une case de collision (px du monde). */
  tile: 20,

  match: { roundsToWin: 3, roundTime: 99, countdown: 3, roundEndDelay: 2.4, minPlayers: 2, maxPlayers: 4 },

  player: {
    size: 28,
    hitRadius: 16,
    maxSpeed: 275,
    accel: 15,
    hp: 100,
    spawnProtection: 1.4,
    hitInvuln: 0.12,
    /** Échelle d'affichage des sprites (cellules de 96 px). */
    spriteScale: 1.25,
  },

  weapon: {
    maxAmmo: 3,
    reloadTime: 1.05,
    bulletSpeed: 620,
    bulletRadius: 6,
    damage: 25,
    bounces: 1,
    knockback: 190,
    recoil: 60,
    bulletLife: 2.0,
  },

  /** Portail rouge : dégâts à l'entrée, puis toutes les `interval` secondes tant qu'on y reste. */
  portal: { damage: 3, interval: 1 },

  super: {
    /** Le super est prêt après 3 balles qui touchent : 3 × 34 = 102 ≥ 100. */
    perHit: 34,
    perDamageTaken: 9,
    max: 100,
    bullets: 5,
    cone: 0.9,
    damage: 20,
    speed: 650,
  },
} as const;

export const COLORS = {
  bg: '#10131c',
  floorA: '#171b28',
  floorB: '#1b2030',
  wall: '#3b4560',
  wallTop: '#566285',
  water: '#1f4d7a',
  waterLight: '#2f6ea8',
  danger: '#ff3b4a',
  hud: '#0b0d14',
  text: '#e8ecf8',
  dim: '#8791ad',
} as const;

/** Couleur d'un Commando : nom de la planche dans commando_animations.json. */
export type CommandoColor = 'bleu' | 'orange' | 'vert' | 'violet' | 'rouge';

/** Repère de forme de chaque place : on reconnaît un joueur sans se fier à la couleur. */
export type Shape = 'circle' | 'triangle' | 'square' | 'diamond';

export interface CommandoLook {
  /** Nom affiché (« BLEU »). */
  label: string;
  color: string;
  dark: string;
  glow: string;
  sprite: CommandoColor;
}

/** Les 5 Commandos, dans l'ordre où les bots prennent les couleurs restantes. */
export const COMMANDO_ORDER: readonly CommandoColor[] = ['bleu', 'orange', 'vert', 'violet', 'rouge'];

export const COMMANDOS: Record<CommandoColor, CommandoLook> = {
  bleu: { label: 'BLEU', color: '#3aa0ff', dark: '#1b5fa8', glow: '#9fd2ff', sprite: 'bleu' },
  orange: { label: 'ORANGE', color: '#ffa133', dark: '#b3600f', glow: '#ffd29a', sprite: 'orange' },
  vert: { label: 'VERT', color: '#4fd66b', dark: '#21803a', glow: '#b6f5c3', sprite: 'vert' },
  violet: { label: 'VIOLET', color: '#a77bff', dark: '#5b36b3', glow: '#d9c8ff', sprite: 'violet' },
  rouge: { label: 'ROUGE', color: '#ff5b6e', dark: '#a8233c', glow: '#ffb8c2', sprite: 'rouge' },
};

/** Forme de chaque place : J1 rond, J2 triangle, J3 carré, J4 losange. */
export const SLOT_SHAPES: readonly Shape[] = ['circle', 'triangle', 'square', 'diamond'];

export interface PlayerLook {
  name: string;
  color: string;
  dark: string;
  glow: string;
  head: Shape;
  sprite: CommandoColor;
}

/** Les deux joueurs humains au clavier (couleurs de l'écran Commandes et du mode MULTIJOUEUR). */
export const LOOKS: PlayerLook[] = [
  { name: 'Joueur 1', ...COMMANDOS.bleu, head: 'circle' },
  { name: 'Joueur 2', ...COMMANDOS.orange, head: 'triangle' },
];

// ───────────────────────────── Bots ─────────────────────────────

export type BotLevel = 'facile' | 'moyen' | 'difficile' | 'extreme';

export const BOT_LEVELS: readonly BotLevel[] = ['facile', 'moyen', 'difficile', 'extreme'];

/**
 * Comportement d'un niveau de bot. La difficulté ne vient QUE d'ici : vie, dégâts, vitesse,
 * munitions et règles sont ceux de tous les joueurs (aucune triche).
 */
export interface BotParams {
  label: string;
  /** Phrase affichée sous le réglage et dans les règles. */
  description: string;
  /** Temps de réaction (s) : le bot voit le monde avec ce retard, et attend autant avant de tirer sur une nouvelle cible. */
  reaction: number;
  /** Erreur de visée (px) : écart aléatoire sur le point visé. */
  aimError: number;
  /** Intervalle entre deux décisions (s) : cible, destination, abri. */
  decision: number;
  /** Probabilité d'esquiver une balle qui arrive sur lui. */
  dodge: number;
  /** Probabilité de se mettre à couvert quand il n'a plus de munitions. */
  cover: number;
  /** Anticipation du déplacement de la cible (0 : vise où elle était, 1 : où elle sera). */
  lead: number;
  /** Munitions gardées en réserve (sauf tir presque sûr). */
  reserve: number;
  /** 0 : lance le super dès qu'il est prêt ; 1 : attend une cible proche et bien alignée. */
  superSkill: number;
  /** 0 : vise le plus proche ; 1 : préfère le plus affaibli. */
  focusWeak: number;
  /** Probabilité de marquer un court temps d'arrêt à chaque décision (hésitation). */
  hesitation: number;
  /** Délai minimal entre deux tirs (s). */
  fireDelay: number;
  /** Distance de combat recherchée (px). */
  distance: number;
  /** Portée maximale d'un tir tenté (px). */
  range: number;
}

export const BOTS: Record<BotLevel, BotParams> = {
  facile: {
    label: 'FACILE',
    description: 'FACILE — vise approximativement, réagit lentement, idéal pour apprendre.',
    reaction: 0.5,
    aimError: 34,
    decision: 0.6,
    dodge: 0,
    cover: 0,
    lead: 0,
    reserve: 0,
    superSkill: 0,
    focusWeak: 0,
    hesitation: 0.3,
    fireDelay: 0.55,
    distance: 360,
    range: 560,
  },
  moyen: {
    label: 'MOYEN',
    description: 'MOYEN — vise correctement et esquive parfois : un adversaire honnête.',
    reaction: 0.32,
    aimError: 20,
    decision: 0.4,
    dodge: 0.3,
    cover: 0.35,
    lead: 0.4,
    reserve: 0,
    superSkill: 0.3,
    focusWeak: 0.2,
    hesitation: 0.18,
    fireDelay: 0.35,
    distance: 330,
    range: 620,
  },
  difficile: {
    label: 'DIFFICILE',
    description: 'DIFFICILE — anticipe vos déplacements, esquive souvent et se met à l’abri pour recharger.',
    reaction: 0.2,
    aimError: 10,
    decision: 0.26,
    dodge: 0.6,
    cover: 0.75,
    lead: 0.8,
    reserve: 1,
    superSkill: 0.8,
    focusWeak: 0.6,
    hesitation: 0.08,
    fireDelay: 0.22,
    distance: 310,
    range: 700,
  },
  extreme: {
    label: 'EXTRÊME',
    description: 'EXTRÊME — réflexes éclair, tir précis et anticipé, esquive presque tout : pour les experts.',
    reaction: 0.11,
    aimError: 3,
    decision: 0.15,
    dodge: 0.9,
    cover: 1,
    lead: 1,
    reserve: 1,
    superSkill: 1,
    focusWeak: 1,
    hesitation: 0.03,
    fireDelay: 0.14,
    distance: 300,
    range: 760,
  },
};
