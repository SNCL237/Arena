import { describe, expect, it } from 'vitest';
import { Rng } from '../src/engine';
import { buildArena, spawnPoints } from '../src/demo/arena';
import { BotController } from '../src/demo/bot';
import { BOT_LEVELS, COMMANDO_ORDER, CFG, LOOKS, SLOT_SHAPES } from '../src/demo/config';
import { type Controller, IDLE, type Intent, Match, matchWinner, roundOutcome } from '../src/demo/match';
import { type GameMode, assignColors, buildRoster } from '../src/demo/roster';
import { DEFAULT_MATCH_PREFS, MatchPrefsStore, parseMatchPrefs } from '../src/demo/settings';

const P = (alive: boolean, hp: number): { alive: boolean; hp: number } => ({ alive, hp });

describe('règles de manche (chacun pour soi)', () => {
  it('3 joueurs : le dernier debout gagne', () => {
    expect(roundOutcome([P(false, 0), P(true, 40), P(false, 0)], false)).toBe(1);
    expect(roundOutcome([P(true, 100), P(true, 40), P(false, 0)], false)).toBeNull();
  });
  it('4 joueurs : le dernier debout gagne, personne debout = manche nulle', () => {
    expect(roundOutcome([P(false, 0), P(false, 0), P(false, 0), P(true, 5)], false)).toBe(3);
    expect(roundOutcome([P(false, 0), P(false, 0), P(false, 0), P(false, 0)], false)).toBe(-1);
    expect(roundOutcome([P(true, 10), P(true, 10), P(false, 0), P(true, 99)], false)).toBeNull();
  });
  it('temps écoulé : le survivant qui a le plus de vie gagne', () => {
    expect(roundOutcome([P(true, 50), P(true, 75), P(true, 25)], true)).toBe(1);
    expect(roundOutcome([P(true, 50), P(false, 0), P(true, 25), P(true, 49)], true)).toBe(0);
  });
  it('temps écoulé : égalité en tête = manche nulle (même si un autre a moins)', () => {
    expect(roundOutcome([P(true, 50), P(true, 50), P(true, 25)], true)).toBe(-1);
    expect(roundOutcome([P(true, 75), P(true, 25), P(true, 75), P(true, 75)], true)).toBe(-1);
    // Égalité entre les derniers seulement : le premier gagne.
    expect(roundOutcome([P(true, 100), P(true, 25), P(true, 25), P(false, 0)], true)).toBe(0);
  });
  it('gagnant de la partie au nombre de manches habituel', () => {
    const n = CFG.match.roundsToWin;
    expect(matchWinner([0, n - 1, 1, 2])).toBe(-1);
    expect(matchWinner([0, 1, n, 2])).toBe(2);
  });
});

describe('attribution des couleurs', () => {
  const modes: GameMode[] = ['solo', 'multi'];
  it('jamais deux joueurs de la même couleur, quel que soit le réglage', () => {
    for (const mode of modes) {
      for (const n of [2, 3, 4]) {
        for (const c of COMMANDO_ORDER) {
          const colors = assignColors(mode, n, c);
          expect(colors).toHaveLength(n);
          expect(new Set(colors).size).toBe(n);
          for (const x of colors) expect(COMMANDO_ORDER).toContain(x);
        }
      }
    }
  });
  it('SOLO : le joueur garde sa couleur, les bots prennent les autres', () => {
    expect(assignColors('solo', 4, 'violet')[0]).toBe('violet');
    expect(assignColors('solo', 4, 'violet')).not.toContain(undefined);
  });
  it('MULTIJOUEUR : J1 et J2 gardent leurs couleurs habituelles', () => {
    for (const c of COMMANDO_ORDER) {
      const colors = assignColors('multi', 4, c);
      expect(colors[0]).toBe(LOOKS[0]!.sprite);
      expect(colors[1]).toBe(LOOKS[1]!.sprite);
    }
  });
  it('composition : noms, rôles, touches et formes', () => {
    const solo = buildRoster({ mode: 'solo', players: 4, color: 'rouge', level: 'difficile' });
    expect(solo.map((s) => s.look.name)).toEqual(['Joueur 1', 'Bot 1', 'Bot 2', 'Bot 3']);
    expect(solo.map((s) => s.kind)).toEqual(['human', 'bot', 'bot', 'bot']);
    // En solo, les touches du joueur 1 ET du joueur 2 marchent.
    expect(solo[0]!.keys).toEqual([0, 1]);
    expect(solo.slice(1).every((s) => s.level === 'difficile')).toBe(true);
    const multi = buildRoster({ mode: 'multi', players: 3, color: 'rouge', level: 'facile' });
    expect(multi.map((s) => s.look.name)).toEqual(['Joueur 1', 'Joueur 2', 'Bot 1']);
    expect(multi.map((s) => s.keys)).toEqual([[0], [1], []]);
    expect(new Set(solo.map((s) => s.look.head)).size).toBe(4);
    expect(solo.map((s) => s.look.head)).toEqual(SLOT_SHAPES);
  });
});

describe('préférences de partie sauvegardées', () => {
  it('valeurs par défaut sans sauvegarde', () => {
    expect(parseMatchPrefs(null)).toEqual(DEFAULT_MATCH_PREFS);
  });
  it('relit une sauvegarde valide', () => {
    const raw = JSON.stringify({ solo: { players: 4, color: 'vert', level: 'extreme' }, multi: { players: 3, level: 'facile' } });
    expect(parseMatchPrefs(raw)).toEqual({ solo: { players: 4, color: 'vert', level: 'extreme' }, multi: { players: 3, level: 'facile' } });
  });
  it('ignore les données corrompues ou invalides, champ par champ', () => {
    expect(parseMatchPrefs('{pas du json')).toEqual(DEFAULT_MATCH_PREFS);
    expect(parseMatchPrefs('42')).toEqual(DEFAULT_MATCH_PREFS);
    expect(parseMatchPrefs('null')).toEqual(DEFAULT_MATCH_PREFS);
    expect(parseMatchPrefs('{"solo":"oui","multi":[1,2]}')).toEqual(DEFAULT_MATCH_PREFS);
    const p = parseMatchPrefs('{"solo":{"players":5,"color":"rose","level":"dieu"},"multi":{"players":3,"level":7}}');
    expect(p.solo).toEqual(DEFAULT_MATCH_PREFS.solo);
    expect(p.multi).toEqual({ players: 3, level: DEFAULT_MATCH_PREFS.multi.level });
    expect(parseMatchPrefs('{"solo":{"players":"3"}}').solo.players).toBe(DEFAULT_MATCH_PREFS.solo.players);
  });
  it('enregistre chaque mode à part et recharge, même si le stockage échoue', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const a = new MatchPrefsStore(storage);
    a.remember({ mode: 'solo', players: 3, color: 'violet', level: 'difficile' });
    a.remember({ mode: 'multi', players: 4, color: 'bleu', level: 'extreme' });
    const b = new MatchPrefsStore(storage);
    expect(b.setup('solo')).toEqual({ mode: 'solo', players: 3, color: 'violet', level: 'difficile' });
    expect(b.setup('multi')).toMatchObject({ mode: 'multi', players: 4, level: 'extreme' });
    // Les réglages du jeu (volume…) ne sont pas touchés : clé séparée.
    expect([...mem.keys()]).toEqual(['arena.match.v1']);
    const broken = {
      getItem: () => {
        throw new Error('refusé');
      },
      setItem: () => {
        throw new Error('plein');
      },
    };
    const c = new MatchPrefsStore(broken);
    expect(c.data).toEqual(DEFAULT_MATCH_PREFS);
    expect(() => c.remember({ mode: 'solo', players: 2, color: 'bleu', level: BOT_LEVELS[0]! })).not.toThrow();
  });
});

/** Contrôleur scripté : tire une fois vers la droite au premier pas de combat. */
function shooterRight(): Controller {
  let done = false;
  return {
    kind: 'human',
    think: (): Intent => {
      if (done) return IDLE;
      done = true;
      return { dx: 1, dy: 0, fire: true, superAttack: false };
    },
  };
}
const still: Controller = { kind: 'human', think: () => IDLE };

describe('partie à 2, 3 et 4 joueurs', () => {
  const map = buildArena();
  const sp = spawnPoints(map);

  it('à 2 joueurs : positions opposées ; à 3 et 4 : un coin chacun', () => {
    const two = new Match(map, [still, still]);
    two.setupRound();
    expect(two.players.map((p) => ({ x: p.x, y: p.y }))).toEqual([
      { x: sp[0]!.x, y: sp[0]!.y },
      { x: sp[3]!.x, y: sp[3]!.y },
    ]);
    for (const n of [3, 4]) {
      const m = new Match(map, Array.from({ length: n }, () => still));
      m.setupRound();
      const spots = new Set(m.players.map((p) => `${p.x},${p.y}`));
      expect(spots.size).toBe(n);
      for (const p of m.players) expect(sp.some((s) => s.x === p.x && s.y === p.y)).toBe(true);
    }
  });

  it('chacun pour soi : la balle du joueur 1 blesse le joueur 3', () => {
    const m = new Match(map, [shooterRight(), still, still, still]);
    m.setupRound();
    const [a, b, c, d] = m.players;
    a!.x = 400;
    a!.y = 400;
    c!.x = 650;
    c!.y = 400;
    b!.x = 400;
    b!.y = 800;
    d!.x = 1600;
    d!.y = 800;
    for (const p of m.players) p.invuln = 0;
    for (let i = 0; i < 60; i++) m.step(1 / 60, true);
    expect(c!.hp).toBe(CFG.player.hp - CFG.weapon.damage);
    expect(b!.hp).toBe(CFG.player.hp);
    expect(d!.hp).toBe(CFG.player.hp);
    // Le tireur gagne de la charge de super, la victime aussi (un peu).
    expect(a!.charge).toBe(CFG.super.perHit);
  });

  it('fin de manche : dernier debout, puis à la fin du temps', () => {
    const m = new Match(map, [still, still, still]);
    m.setupRound();
    m.players[0]!.alive = false;
    m.players[2]!.alive = false;
    expect(m.outcome()).toBe(1);
    m.setupRound();
    m.players[1]!.hp = 60;
    m.players[2]!.hp = 30;
    m.roundTime = 0;
    expect(m.outcome()).toBe(0);
  });

  it('hors combat (compte à rebours, fin de manche), les bots ne commandent rien', () => {
    const rng = new Rng(5);
    const m = new Match(map, [new BotController('extreme', rng.fork(), 0), new BotController('extreme', rng.fork(), 1)]);
    m.setupRound();
    const before = m.players.map((p) => ({ x: p.x, y: p.y, ammo: p.ammo }));
    for (let i = 0; i < 120; i++) m.step(1 / 60, false);
    expect(m.players.map((p) => ({ x: p.x, y: p.y, ammo: p.ammo }))).toEqual(before);
    expect(m.bullets).toHaveLength(0);
  });
});
