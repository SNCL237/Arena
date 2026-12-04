import type { Legend } from '../../engine';

/**
 * Arène 1 : « La Fonderie » (usine au portail rouge).
 *
 * L'image sert de décor ; la grille ci-dessous dit au jeu où sont les obstacles.
 * Chaque caractère = une case de 20 × 20 px du monde (l'arène fait 100 × 56 cases = 2000 × 1120 px, plein écran).
 * L'image large est construite par tools/arena-wide/build.py et la grille par tools/arena-wide/grid.py.
 * On ne décrit que le quart haut-gauche : il est reflété horizontalement puis verticalement, ce qui rend
 * l'arène parfaitement symétrique, donc équitable.
 *
 *   #  mur, tuyaux de la bordure : bloque les joueurs et les tirs (les balles rebondissent)
 *   C  caisses et fûts : abris, bloquent les joueurs et les tirs
 *   P  portail rouge : on peut y entrer, mais il blesse
 *   S  trappe : point d'apparition
 *   .  sol libre (flaques vertes, chaînes, anneau de tuyaux bas : simple décor)
 *
 * Pour vérifier l'alignement en jeu : F4 affiche les cases par-dessus l'image.
 */
export const ARENE1_QUARTER = [
  '##################################################',
  '##################################################',
  '##################################################',
  '########.C..################################......',
  '########CCC.......................................',
  '########CCCC......................................',
  '####.....CCC......................................',
  '####......CC......................................',
  '####CC..S.CC......................................',
  '####CCC...........................................',
  '####CCC...........................................',
  '####CCC...........................................',
  '####CCC...............................CCCCC.......',
  '####CCC...............................CCCCC.......',
  '######................................CCCCC.......',
  '######................................CCCCC.......',
  '######............................................',
  '######............................................',
  '######....CCCCC...................................',
  '######....CCCCC...................................',
  '######....CCCCC...................................',
  '######....CCCCC...................................',
  '######....CCCCC................................PPP',
  '######....CCCCC.........CCCC..................PPPP',
  '######....CCCCC.........CCCC.................PPPPP',
  '######..................CCCC................PPPPPP',
  '######..................CCCC................PPPPPP',
  '######..................CCCC................PPPPPP',
];

export const ARENE1_LEGEND: Legend = {
  '#': { name: 'mur', solid: true },
  C: { name: 'caisse', solid: true },
  P: { name: 'portail' },
  S: { marker: 'spawn' },
};

export const ARENE1 = {
  name: 'La Fonderie',
  image: 'assets/arenes/arene1-large.jpg',
  quarter: ARENE1_QUARTER,
  legend: ARENE1_LEGEND,
  /** Centre et rayons du portail, en pixels du monde (l'image n'est plus déformée : c'est un cercle). */
  portal: { x: 1000, y: 560, rx: 124, ry: 124 },
};
