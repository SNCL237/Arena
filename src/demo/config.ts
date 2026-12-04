/** Toutes les valeurs d'équilibrage au même endroit, à ajuster pendant les tests. */
export const CFG = {
  /** Écran logique : l'arène (monde de 2000 × 1120 px) l'occupe en entier, jauges par-dessus. */
  screen: { w: 2020, h: 1120 },
  /** Taille d'une case de collision (px du monde). */
  tile: 20,

  match: { roundsToWin: 3, roundTime: 99, countdown: 3, roundEndDelay: 2.4 },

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

export interface PlayerLook {
  name: string;
  color: string;
  dark: string;
  glow: string;
  head: 'circle' | 'triangle';
  /** Couleur du Commando : nom de la planche dans commando_animations.json. */
  sprite: 'bleu' | 'orange' | 'vert' | 'violet' | 'rouge';
}

export const LOOKS: PlayerLook[] = [
  { name: 'Joueur 1', color: '#3aa0ff', dark: '#1b5fa8', glow: '#9fd2ff', head: 'circle', sprite: 'bleu' },
  { name: 'Joueur 2', color: '#ffa133', dark: '#b3600f', glow: '#ffd29a', head: 'triangle', sprite: 'orange' },
];
