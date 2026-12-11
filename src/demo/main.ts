import { AudioBank, Debug, MusicPlayer, Effects, Game, Input, Renderer, Rng, type Bindings, SpriteLibrary, type SpriteSheetMeta, loadImage, loadJson } from '../engine';
import { CURRENT_ARENA, buildArena } from './arena';
import { CFG } from './config';
import { ACTIONS, type Action, type Shared } from './ctx';
import { PlayScene } from './play';
import { ControlsScene } from './scenes/controls';
import { MenuScene } from './scenes/menu';
import { ModeScene } from './scenes/mode';
import { RulesScene } from './scenes/rules';
import { SettingsScene } from './scenes/settings';
import { SetupScene } from './scenes/setup';
import { type LoadState, SplashScene } from './scenes/splash';
import { MatchPrefsStore, SettingsStore, isFullscreen } from './settings';
import { defineMusic, defineSounds, loadSoundFiles } from './sounds';
import { Nav, loadArt, loadFonts } from './ui';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new Renderer(canvas, CFG.screen.w, CFG.screen.h);
const game = new Game(renderer, 60);

// Dispositions par défaut. Les touches sont des positions physiques : ZQSD sur un clavier AZERTY
// et WASD sur un QWERTY désignent les mêmes touches, donc une seule disposition sert aux deux.
const defaults: Bindings<Action>[] = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', fire: 'KeyF', super: 'KeyG' },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', fire: 'Enter', super: 'ShiftRight' },
];
const input = new Input<Action>(ACTIONS, defaults);
input.load();
input.attachPointer(canvas, (x, y) => renderer.toLogical(x, y));

// Rejouer une situation : ajouter ?seed=123 à l'adresse fixe le hasard.
const seedParam = new URLSearchParams(location.search).get('seed');
const rng = new Rng(seedParam ? Number(seedParam) : undefined);

// Réglages du joueur (volume, muet, plein écran), rechargés à chaque visite.
const settings = new SettingsStore();
const audio = new AudioBank();
defineSounds(audio);
void loadSoundFiles(audio);
audio.volume = settings.data.volume;
audio.muted = settings.data.muted;

// Musique de fond : « hors-jeux » dans les menus, « en-jeux » pendant la partie, fondu entre les deux.
// Même volume et même coupure (M) que les effets.
const music = new MusicPlayer();
defineMusic(music);

const nav = new Nav(game);
game.onTick(() => input.endTick());
game.onFrame((dt) => {
  music.play(game.scene === 'play' ? 'game' : 'menu');
  music.update(dt, audio.volume, audio.muted);
});

// 1. Écran de démarrage tout de suite ; le chargement se fait pendant qu'il s'affiche.
//    Les illustrations et les polices des menus arrivent en premier.
const artReady = loadArt();
const fontsReady = loadFonts();
const load: LoadState = { done: false, progress: 0, error: null };
game.register('splash', new SplashScene({ input, audio, nav, settings, loading: () => load }));
game.start('splash');

// 2. Chargement de l'arène et de la description des personnages, avec progression.
//    Les planches des Commandos ne sont chargées qu'à la demande : seules les couleurs
//    affichées (préparation, règles) ou jouées sont téléchargées.
const SPRITES = 'assets/commando/commando_animations.json';
let play: PlayScene | null = null;

async function loadAll(): Promise<void> {
  const total = 4;
  let n = 0;
  const step = <T>(p: Promise<T>): Promise<T> =>
    p.then((v) => {
      n++;
      load.progress = n / total;
      return v;
    });
  const [meta, arenaImage] = await Promise.all([
    step(loadJson<SpriteSheetMeta>(SPRITES)),
    step(loadImage(CURRENT_ARENA.image)),
    step(artReady),
    step(fontsReady),
  ]);

  const shared: Shared = {
    game,
    r: renderer,
    input,
    map: buildArena(),
    fx: new Effects(rng.fork()),
    audio,
    debug: new Debug(),
    rng,
    sprites: new SpriteLibrary(SPRITES, meta),
    arenaImage,
    nav,
    settings,
    prefs: new MatchPrefsStore(),
  };
  shared.debug.extra['graine'] = rng.seed;

  play = new PlayScene(shared);
  game.register('menu', new MenuScene(shared));
  game.register('mode', new ModeScene(shared));
  game.register('setup', new SetupScene(shared));
  game.register('settings', new SettingsScene(shared));
  game.register('controls', new ControlsScene(shared));
  game.register('rules', new RulesScene(shared));
  game.register('play', play);
  load.done = true;

  // Accès console pour les tests : window.arena.
  (window as unknown as { arena: unknown }).arena = { ...shared, play, music };
}

loadAll().catch((err: unknown) => {
  load.error = err instanceof Error ? err.message : String(err);
});

// M : couper / rétablir le son, partout (sauf pendant la saisie d'une touche).
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !input.capturing && !e.repeat) {
    settings.set('muted', audio.toggleMute());
  }
});

// Le plein écran peut être quitté avec Échap : on garde le réglage à jour.
document.addEventListener('fullscreenchange', () => settings.set('fullscreen', isFullscreen()));

// Changement d'onglet ou de fenêtre : la partie se met en pause toute seule.
const autoPause = (): void => {
  if (game.scene === 'play') play?.requestPause();
};
window.addEventListener('blur', autoPause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) autoPause();
  music.setSuspended(document.hidden);
});
