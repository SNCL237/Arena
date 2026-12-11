import { describe, expect, it } from 'vitest';
import { GridPath, Rng, TileMap } from '../src/engine';
import { buildArena, spawnPoints } from '../src/demo/arena';
import { BotController, navFor } from '../src/demo/bot';
import { BOT_LEVELS, CFG } from '../src/demo/config';
import { type Controller, IDLE, type Intent, Match } from '../src/demo/match';

/** Grille de texte → GridPath (« # » = mur). */
function grid(rows: string[]): GridPath {
  return new GridPath(rows[0]!.length, rows.length, (c, r) => rows[r]?.[c] !== undefined && rows[r]![c] !== '#');
}

/** Un chemin valide : cases praticables, pas d'une case au plus, aucun coin de mur coupé. */
function expectValidPath(g: GridPath, path: { col: number; row: number }[]): void {
  for (let i = 0; i < path.length; i++) {
    const c = path[i]!;
    expect(g.isWalkable(c.col, c.row)).toBe(true);
    if (i === 0) continue;
    const p = path[i - 1]!;
    const dc = c.col - p.col;
    const dr = c.row - p.row;
    expect(Math.max(Math.abs(dc), Math.abs(dr))).toBe(1);
    if (dc !== 0 && dr !== 0) {
      expect(g.isWalkable(p.col + dc, p.row)).toBe(true);
      expect(g.isWalkable(p.col, p.row + dr)).toBe(true);
    }
  }
}

describe('recherche de chemin (A*)', () => {
  const rows = [
    '..........', //
    '....#.....',
    '....#.....',
    '....#.....',
    '....#.....',
    '..........',
  ];
  const g = grid(rows);

  it('contourne un mur', () => {
    const path = g.find(1, 3, 8, 3)!;
    expect(path).not.toBeNull();
    expect(path[0]).toEqual({ col: 1, row: 3 });
    expect(path[path.length - 1]).toEqual({ col: 8, row: 3 });
    expectValidPath(g, path);
    // Le mur barre la ligne droite : le chemin passe forcément par le haut ou le bas.
    expect(path.some((c) => c.row === 0 || c.row === 5)).toBe(true);
  });

  it('ne traverse jamais un mur et ne coupe aucun coin', () => {
    const maze = ['.#........', '.#.####.#.', '.#.#....#.', '...#.##.#.', '####.#..#.', '.....#....'];
    const m = grid(maze);
    const rng = new Rng(7);
    let found = 0;
    for (let k = 0; k < 200; k++) {
      const a = { c: rng.int(0, 9), r: rng.int(0, 5) };
      const b = { c: rng.int(0, 9), r: rng.int(0, 5) };
      if (!m.isWalkable(a.c, a.r) || !m.isWalkable(b.c, b.r)) continue;
      const path = m.find(a.c, a.r, b.c, b.r);
      if (path) {
        found++;
        expectValidPath(m, path);
      }
    }
    expect(found).toBeGreaterThan(50);
  });

  it('cible inaccessible : renvoie null sans boucler', () => {
    const closed = ['.....#...', '.....#.#.', '.....##..', '.........'];
    const m = grid(['.....###.', '.....#.#.', '.....###.', '.........']);
    expect(m.find(0, 0, 6, 1)).toBeNull();
    // Départ ou arrivée dans un mur : null.
    expect(grid(closed).find(5, 0, 0, 0)).toBeNull();
    // Recherche bornée : elle s'arrête même si la cible est loin.
    expect(g.find(0, 0, 9, 5, 5)).toBeNull();
    expect(g.visited).toBeLessThanOrEqual(6);
  });

  it('départ = arrivée, et case praticable la plus proche', () => {
    expect(g.find(2, 2, 2, 2)).toEqual([{ col: 2, row: 2 }]);
    expect(g.nearestWalkable(4, 2)).not.toBeNull();
    expect(g.isWalkable(g.nearestWalkable(4, 2)!.col, g.nearestWalkable(4, 2)!.row)).toBe(true);
    expect(grid(['###', '###']).nearestWalkable(1, 1, 3)).toBeNull();
  });

  it('préfère un détour à une zone qui coûte cher (portail)', () => {
    const lava = new GridPath(9, 5, () => true, (c, r) => (c === 4 && r < 4 ? 50 : 1));
    const path = lava.find(0, 0, 8, 0)!;
    expect(path.some((c) => c.col === 4 && c.row < 4)).toBe(false);
  });
});

describe('arène 1 : grille de déplacement des bots', () => {
  const map = buildArena();
  const nav = navFor(map);
  const sp = spawnPoints(map);

  it('relie chaque trappe à chaque autre, sans toucher un obstacle', () => {
    const half = CFG.player.size / 2;
    for (const a of sp) {
      for (const b of sp) {
        if (a === b) continue;
        const s = nav.path.nearestWalkable(Math.floor(a.x / 20), Math.floor(a.y / 20))!;
        const e = nav.path.nearestWalkable(Math.floor(b.x / 20), Math.floor(b.y / 20))!;
        const path = nav.path.find(s.col, s.row, e.col, e.row)!;
        expect(path).not.toBeNull();
        expectValidPath(nav.path, path);
        // Un Commando centré sur chaque case du chemin ne chevauche aucune case solide.
        for (const c of path) {
          const x = (c.col + 0.5) * 20;
          const y = (c.row + 0.5) * 20;
          for (const [dx, dy] of [[-half, -half], [half - 0.01, -half], [-half, half - 0.01], [half - 0.01, half - 0.01]] as const) {
            expect(map.isSolid(Math.floor((x + dx) / 20), Math.floor((y + dy) / 20))).toBe(false);
          }
        }
      }
    }
  });

  it('contourne le portail quand un détour existe', () => {
    const s = nav.path.nearestWalkable(Math.floor(sp[0]!.x / 20), Math.floor(sp[0]!.y / 20))!;
    const e = nav.path.nearestWalkable(Math.floor(sp[3]!.x / 20), Math.floor(sp[3]!.y / 20))!;
    const path = nav.path.find(s.col, s.row, e.col, e.row)!;
    expect(path.some((c) => map.tileAt(c.col, c.row)?.name === 'portail')).toBe(false);
  });
});

describe('ligne de tir', () => {
  const map = new TileMap(['..........', '....C.....', '..........'], { C: { name: 'caisse', solid: true }, '~': { name: 'eau', solid: true, blocksShots: false } }, 20);

  it('dégagée en terrain libre, bloquée par une caisse', () => {
    expect(map.shotClear(10, 10, 190, 10, 6)).toBe(true);
    expect(map.shotClear(10, 30, 190, 30, 6)).toBe(false);
    expect(map.sightClear(10, 10, 190, 10)).toBe(true);
    expect(map.sightClear(10, 30, 190, 30)).toBe(false);
  });

  it('tient compte de l’épaisseur de la balle', () => {
    // La ligne passe à 5 px du coin de la caisse : une balle de rayon 6 la touche.
    expect(map.shotClear(10, 15, 190, 15, 6)).toBe(false);
    expect(map.shotClear(10, 15, 190, 15, 2)).toBe(true);
  });

  it("l'eau laisse passer les tirs", () => {
    const water = new TileMap(['.....', '..~..', '.....'], { '~': { name: 'eau', solid: true, blocksShots: false } }, 20);
    expect(water.shotClear(10, 30, 80, 30, 6)).toBe(true);
  });
});

/** Joueur immobile : une cible pour les tests. */
const still: Controller = { kind: 'human', think: (): Intent => IDLE };

/** Arène de test : un couloir, avec ou sans mur au milieu. */
function corridor(wall: boolean): TileMap {
  const rows: string[] = [];
  for (let r = 0; r < 9; r++) {
    let row = '';
    for (let c = 0; c < 40; c++) row += r === 0 || r === 8 || c === 0 || c === 39 || (wall && c === 20 && r > 0 && r < 8) ? '#' : '.';
    rows.push(row);
  }
  return new TileMap(rows, { '#': { name: 'mur', solid: true } }, 20);
}

function duelInCorridor(wall: boolean, level: (typeof BOT_LEVELS)[number]): number {
  const map = corridor(wall);
  let shots = 0;
  const bot = new BotController(level, new Rng(3), 0);
  const m = new Match(map, [bot, still], { shoot: (p) => (p.idx === 0 ? shots++ : 0) });
  m.setupRound();
  const [a, b] = m.players;
  a!.x = 100;
  a!.y = 90;
  b!.x = 700;
  b!.y = 90;
  for (const p of m.players) p.invuln = 0;
  for (let i = 0; i < 60 * 3; i++) {
    m.step(1 / 60, true);
    // La cible ne bouge pas et n'est pas tuée : on mesure seulement les tirs.
    b!.hp = 100;
    b!.x = 700;
    b!.y = 90;
  }
  return shots;
}

describe('bots', () => {
  it('ne tirent jamais sans ligne de tir dégagée', () => {
    for (const level of BOT_LEVELS) expect(duelInCorridor(true, level)).toBe(0);
  });

  it('tirent quand la ligne est dégagée', () => {
    for (const level of BOT_LEVELS) expect(duelInCorridor(false, level)).toBeGreaterThan(0);
  });

  it('IA légère : moins de 1 ms par pas en moyenne à 4 joueurs dont 3 bots', () => {
    const rng = new Rng(11);
    const bots = [new BotController('extreme', rng.fork(), 1), new BotController('difficile', rng.fork(), 2), new BotController('moyen', rng.fork(), 3)];
    const m = new Match(buildArena(), [still, ...bots]);
    m.setupRound();
    let total = 0;
    let steps = 0;
    for (let round = 0; round < 3; round++) {
      m.setupRound();
      for (let i = 0; i < 60 * 30; i++) {
        const t0 = performance.now();
        m.step(1 / 60, true);
        total += performance.now() - t0;
        steps++;
        if (m.outcome() !== null) break;
      }
    }
    // Le pas complet (IA + balles + collisions) reste bien sous la milliseconde en moyenne.
    expect(total / steps).toBeLessThan(1);
    expect(m.aiMs).toBeLessThan(1);
  });

  it('restent hors du portail presque tout le temps et ne restent pas bloqués', () => {
    const rng = new Rng(21);
    let botTime = 0;
    let portalTime = 0;
    let stuck = 0;
    for (let round = 0; round < 6; round++) {
      const bots = [0, 1, 2, 3].map((i) => new BotController(BOT_LEVELS[(i + round) % 4]!, rng.fork(), i));
      const m = new Match(buildArena(), bots);
      m.setupRound();
      for (const p of m.players) p.invuln = 0;
      const last = m.players.map((p) => ({ x: p.x, y: p.y, t: 0 }));
      for (let i = 0; i < 60 * 40 && m.outcome() === null; i++) {
        m.step(1 / 60, true);
        for (const p of m.players) {
          if (!p.alive) continue;
          botTime++;
          if (p.inPortal) portalTime++;
          // Immobile au même endroit plus de 4 s : bloqué.
          const l = last[p.idx]!;
          if (Math.hypot(p.x - l.x, p.y - l.y) > 30) {
            l.x = p.x;
            l.y = p.y;
            l.t = 0;
          } else if ((l.t += 1 / 60) > 4) {
            stuck++;
            l.t = 0;
          }
        }
      }
    }
    expect(portalTime / botTime).toBeLessThan(0.03);
    expect(stuck).toBe(0);
  });
});
