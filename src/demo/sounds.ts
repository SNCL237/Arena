import type { AudioBank, MusicPlayer, SampleOptions } from '../engine';

/** Dossier des sons (public/assets/sons), rangé par usage. */
const SONS = 'assets/sons';
const url = (path: string): string => encodeURI(`${SONS}/${path}`);

const SFX = 'effets sonores/game_sfx';
const UI = 'effets sonores/interfaces_ui';

/**
 * Effets lus depuis des fichiers : ils remplacent la recette synthétique du même nom
 * (les noms sont ceux utilisés dans le jeu et les menus).
 */
const SAMPLES: ({ name: string; file: string } & SampleOptions)[] = [
  // Partie
  { name: 'shoot', file: `${SFX}/tir.wav`, volume: 0.55 },
  { name: 'reloadFull', file: `${SFX}/recharge.mp3`, volume: 0.7 },
  { name: 'hit', file: `${SFX}/bullet-impact-on-player.mp3`, volume: 0.8, jitter: 0.06 },
  { name: 'wall', file: `${SFX}/bullet-impact-on-object.mp3`, volume: 0.55, jitter: 0.08 },
  { name: 'bounce', file: `${SFX}/bullet-impact-on-object.mp3`, volume: 0.4, jitter: 0.12 },
  // Élimination : la partie forte du fichier (14 s au total), coupée avec un fondu.
  { name: 'boom', file: `${SFX}/mort.wav`, volume: 0.75, offset: 0.8, duration: 2.6, fadeOut: 0.9, jitter: 0 },
  // Pas : joués en boucle tant que le joueur bouge (de la 1re à la 8e foulée du fichier).
  { name: 'steps', file: `${SFX}/Sound Effects - Footsteps.wav`, volume: 0.45, offset: 0.45, duration: 4.94 },
  // Interface : valider (et ouvrir une fenêtre), changer de sélection, revenir (et fermer).
  { name: 'confirm', file: `${UI}/ouverture_modal.wav`, volume: 0.7, duration: 0.35, fadeOut: 0.1, jitter: 0 },
  { name: 'menu', file: `${UI}/ouverture_modal.wav`, volume: 0.35, duration: 0.2, fadeOut: 0.08, jitter: 0.04 },
  { name: 'back', file: `${UI}/fermeture_modal.wav`, volume: 0.7, duration: 0.35, fadeOut: 0.1, jitter: 0 },
];

/** Musique : « hors-jeux » dans les menus, « en-jeux » pendant la partie. */
const MUSIC = {
  menu: [
    'fond sonore/hors-jeux/apalonbeats-war-633784.mp3',
    'fond sonore/hors-jeux/paulyudin-war-493487.mp3',
    'fond sonore/hors-jeux/the_mountain-war-481763.mp3',
    'fond sonore/hors-jeux/Timeless Guitar Remix Tik Tok ver.mp3',
  ],
  game: [
    'fond sonore/en-jeux/Joyner Lucas - Mask Off Remix Mask On.mp3',
    'fond sonore/en-jeux/Joyner Lucas - Revenge official audio ADHD.mp3',
    'fond sonore/en-jeux/Travis Scott - Highest in the room tiktok version remix.mp3',
    'fond sonore/en-jeux/Travis Scott Ft. Future 2 Chainz - 3500 For The Coat CDQ.mp3',
  ],
};

export function defineSounds(a: AudioBank): void {
  a.define('shoot', { wave: 'square', from: 700, to: 160, duration: 0.1, volume: 0.22, noise: 0.25 });
  a.define('reloadFull', { wave: 'triangle', from: 520, to: 880, duration: 0.12, volume: 0.2, jitter: 0 });
  a.define('bounce', { wave: 'triangle', from: 900, to: 1500, duration: 0.07, volume: 0.22, jitter: 0.1 });
  a.define('wall', { wave: 'square', from: 260, to: 90, duration: 0.05, volume: 0.12, noise: 0.5 });
  a.define('hit', { wave: 'sawtooth', from: 340, to: 70, duration: 0.16, volume: 0.45, noise: 0.45 });
  a.define('cancel', { wave: 'triangle', from: 1200, to: 400, duration: 0.07, volume: 0.18 });
  a.define('empty', { wave: 'square', from: 130, to: 110, duration: 0.06, volume: 0.15, jitter: 0.02 });
  a.define('super', { wave: 'sawtooth', from: 180, to: 1400, duration: 0.4, volume: 0.35, noise: 0.2 });
  a.define('superReady', { wave: 'sine', from: 880, to: 1760, duration: 0.18, volume: 0.3 });
  a.define('burn', { wave: 'sawtooth', from: 520, to: 160, duration: 0.18, volume: 0.25, noise: 0.6 });
  a.define('boom', { wave: 'sawtooth', from: 220, to: 30, duration: 0.7, volume: 0.6, noise: 0.85 });
  a.define('tick', { wave: 'sine', from: 660, duration: 0.09, volume: 0.3, jitter: 0 });
  a.define('go', { wave: 'sine', from: 990, to: 1320, duration: 0.3, volume: 0.35, jitter: 0 });
  a.define('win', { wave: 'triangle', from: 523, to: 1046, duration: 0.5, volume: 0.35, jitter: 0 });
  a.define('confirm', { wave: 'triangle', from: 660, to: 1320, duration: 0.12, volume: 0.28, jitter: 0 });
  a.define('back', { wave: 'triangle', from: 700, to: 380, duration: 0.1, volume: 0.22, jitter: 0 });
  a.define('menu', { wave: 'triangle', from: 600, to: 800, duration: 0.05, volume: 0.2, jitter: 0 });
  a.define('error', { wave: 'square', from: 200, to: 120, duration: 0.15, volume: 0.2, jitter: 0 });
}

/** Charge les effets en fichiers (en arrière-plan : la recette sert tant qu'ils ne sont pas prêts). */
export function loadSoundFiles(a: AudioBank): Promise<void> {
  return Promise.all(SAMPLES.map(({ name, file, ...opts }) => a.load(name, url(file), opts))).then(() => undefined);
}

export function defineMusic(m: MusicPlayer): void {
  m.define('menu', MUSIC.menu.map(url));
  m.define('game', MUSIC.game.map(url));
}
