import { TileMap } from '../engine';
import { ARENE1 } from './arenes/arene1';
import { CFG } from './config';

/** Reflète un quart d'arène en miroir horizontal puis vertical : symétrie parfaite, donc équitable. */
export function mirrorQuarter(quarter: readonly string[]): string[] {
  const flipH = (s: string): string => [...s].reverse().join('');
  const top = quarter.map((row) => row + flipH(row));
  const bottom = [...top].reverse();
  return [...top, ...bottom];
}

/** L'arène jouée (une seule pour l'instant). */
export const CURRENT_ARENA = ARENE1;

export function buildArena(def = CURRENT_ARENA): TileMap {
  return new TileMap(mirrorQuarter(def.quarter), def.legend, CFG.tile);
}

/** Points d'apparition : haut-gauche, haut-droite, bas-gauche, bas-droite. Les duels utilisent la diagonale. */
export function spawnPoints(map: TileMap): { x: number; y: number }[] {
  return map.markers.get('spawn') ?? [];
}
