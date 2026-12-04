import type { AudioBank, Debug, Effects, Game, Input, Renderer, Rng, SpriteSheet, TileMap } from '../engine';

export type Action = 'up' | 'down' | 'left' | 'right' | 'fire' | 'super';

export const ACTIONS: readonly Action[] = ['up', 'down', 'left', 'right', 'fire', 'super'];

export const ACTION_NAMES: Record<Action, string> = {
  up: 'Haut',
  down: 'Bas',
  left: 'Gauche',
  right: 'Droite',
  fire: 'Tirer',
  super: 'Super',
};

import type { SettingsStore } from './settings';
import type { Nav } from './ui';

/** Ce que partagent toutes les scènes : un seul objet, construit dans main.ts. */
export interface Shared {
  game: Game;
  r: Renderer;
  input: Input<Action>;
  map: TileMap;
  fx: Effects;
  audio: AudioBank;
  debug: Debug;
  rng: Rng;
  /** Planche du Commando de chaque joueur (couleur du joueur). */
  sheets: SpriteSheet[];
  /** Décor de l'arène (image). */
  arenaImage: HTMLImageElement;
  /** Changement d'écran avec fondu. */
  nav: Nav;
  /** Réglages du joueur (volume, plein écran), sauvegardés. */
  settings: SettingsStore;
}
