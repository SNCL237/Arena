import { describe, expect, it } from 'vitest';
import {
  Input,
  Rng,
  SpatialGrid,
  TileMap,
  World,
  circleCircle,
  pushCircleOutOfRect,
  reflect,
  segmentVsCircle,
  sweepCircleVsRect,
} from '../src/engine';
import { buildArena, mirrorQuarter, spawnPoints } from '../src/demo/arena';

describe('Rng', () => {
  it('rejoue la même suite avec la même graine', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const sa = Array.from({ length: 20 }, () => a.next());
    const sb = Array.from({ length: 20 }, () => b.next());
    expect(sa).toEqual(sb);
    expect(new Rng(43).next()).not.toBe(sa[0]);
  });
  it('reste dans les bornes', () => {
    const r = new Rng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = r.int(3, 5);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(5);
    }
  });
});

describe('collisions', () => {
  const wall = { x: 100, y: 0, w: 2, h: 200 }; // mur très fin

  it("une balle très rapide ne traverse pas un mur fin", () => {
    // 5000 px parcourus en un pas : sans balayage elle sauterait par-dessus le mur.
    const hit = sweepCircleVsRect(0, 100, 5000, 100, 4, wall);
    expect(hit).not.toBeNull();
    expect(hit!.nx).toBe(-1);
    expect(hit!.x).toBeCloseTo(96, 5);
    expect(hit!.t).toBeCloseTo(96 / 5000, 6);
  });

  it('ne signale rien si le trajet passe à côté', () => {
    expect(sweepCircleVsRect(0, 300, 500, 300, 4, wall)).toBeNull();
    expect(sweepCircleVsRect(0, 100, 50, 100, 4, wall)).toBeNull();
  });

  it("touche un coin avec la bonne normale (cercle de coin)", () => {
    const box = { x: 100, y: 100, w: 50, h: 50 };
    // Tir en diagonale vers le coin haut-gauche.
    const hit = sweepCircleVsRect(60, 60, 140, 140, 5, box);
    expect(hit).not.toBeNull();
    expect(hit!.nx).toBeLessThan(0);
    expect(hit!.ny).toBeLessThan(0);
    expect(Math.hypot(hit!.nx, hit!.ny)).toBeCloseTo(1, 5);
  });

  it('rate le coin quand la balle passe juste à côté', () => {
    const box = { x: 100, y: 100, w: 50, h: 50 };
    // Passe à 10 px du coin (rayon 5) : pas de contact.
    expect(sweepCircleVsRect(0, 87, 300, 87, 5, box)).toBeNull();
  });

  it('segment contre cercle', () => {
    const h = segmentVsCircle(0, 0, 100, 0, { x: 50, y: 0, r: 10 });
    expect(h!.t).toBeCloseTo(0.4, 5);
    expect(h!.nx).toBeCloseTo(-1, 5);
    expect(segmentVsCircle(0, 30, 100, 30, { x: 50, y: 0, r: 10 })).toBeNull();
  });

  it('pousse un cercle hors du rectangle', () => {
    const c = { x: 98, y: 50, r: 10 };
    expect(pushCircleOutOfRect(c, { x: 100, y: 0, w: 50, h: 100 })).toBe(true);
    expect(c.x).toBeCloseTo(90, 5);
  });

  it('cercles', () => {
    expect(circleCircle({ x: 0, y: 0, r: 5 }, { x: 8, y: 0, r: 5 })).toBe(true);
    expect(circleCircle({ x: 0, y: 0, r: 5 }, { x: 11, y: 0, r: 5 })).toBe(false);
  });

  it('réflexion', () => {
    const v = reflect(3, 4, -1, 0);
    expect(v.x).toBe(-3);
    expect(v.y).toBe(4);
  });
});

describe('SpatialGrid', () => {
  it('renvoie les voisins sans doublon', () => {
    const g = new SpatialGrid<string>(32);
    g.insert('a', 10, 10, 40); // sur plusieurs cases
    g.insert('b', 500, 500, 5);
    const near = g.query(20, 20, 10);
    expect(near).toEqual(['a']);
    expect(g.query(500, 500, 3)).toEqual(['b']);
  });
});

describe('TileMap', () => {
  const rows = ['#####', '#S..#', '#.#.#', '#..S#', '#####'];
  const map = new TileMap(rows, { '#': { name: 'mur', solid: true }, S: { marker: 'spawn' } }, 10);

  it('lit la grille et les marqueurs', () => {
    expect(map.cols).toBe(5);
    expect(map.isSolid(0, 0)).toBe(true);
    expect(map.isSolid(1, 1)).toBe(false);
    expect(map.isSolid(-1, 2)).toBe(true); // hors carte = solide
    expect(map.markers.get('spawn')).toHaveLength(2);
  });

  it('refuse une grille irrégulière', () => {
    expect(() => new TileMap(['###', '##'], {}, 10)).toThrow();
  });

  it('un joueur glisse le long du mur', () => {
    const rect = { x: 12, y: 12, w: 6, h: 6 };
    // On pousse vers le mur de gauche (x=10) en diagonale : x est bloqué, y avance.
    const res = map.moveRect(rect, -20, 5);
    expect(res.hitX).toBe(true);
    expect(rect.x).toBe(10);
    expect(rect.y).toBeCloseTo(17, 5);
  });

  it('ne traverse jamais un mur même avec un très grand déplacement', () => {
    const rect = { x: 12, y: 12, w: 6, h: 6 };
    map.moveRect(rect, 0, 500);
    expect(rect.y + rect.h).toBeLessThanOrEqual(40);
  });

  it('le balayage de tir trouve le mur', () => {
    const hit = map.sweepShot(15, 15, 15, 400, 2);
    expect(hit).not.toBeNull();
    expect(hit!.ny).toBe(-1);
  });

  it('eau : bloque les déplacements mais pas les tirs', () => {
    const m = new TileMap(['#####', '#.~.#', '#####'], { '#': { name: 'mur', solid: true }, '~': { name: 'eau', solid: true, blocksShots: false } }, 10);
    expect(m.isSolid(2, 1)).toBe(true);
    expect(m.blocksShots(2, 1)).toBe(false);
    expect(m.sweepShot(15, 15, 60, 15, 2)!.nx).toBe(-1); // arrêté par le mur de droite, pas par l'eau
    expect(m.sweepShot(15, 15, 60, 15, 2)!.x).toBeCloseTo(38, 5);
  });
});

describe('arène 1 (La Fonderie)', () => {
  const map = buildArena();
  it('fait 100 × 56 cases de 20 px (2000 × 1120, plein écran)', () => {
    expect(map.cols).toBe(100);
    expect(map.rows).toBe(56);
    expect(map.width).toBe(2000);
    expect(map.height).toBe(1120);
  });
  it('est symétrique par miroir horizontal et vertical', () => {
    for (let row = 0; row < map.rows; row++) {
      for (let col = 0; col < map.cols; col++) {
        const a = map.tileAt(col, row)?.name;
        expect(map.tileAt(map.cols - 1 - col, row)?.name).toBe(a);
        expect(map.tileAt(col, map.rows - 1 - row)?.name).toBe(a);
      }
    }
  });
  it('a quatre points de départ libres, avec de la place autour', () => {
    const sp = spawnPoints(map);
    expect(sp).toHaveLength(4);
    for (const p of sp) {
      const c = Math.floor(p.x / 20);
      const r = Math.floor(p.y / 20);
      expect(map.isSolid(c, r)).toBe(false);
      expect(map.isSolid(c, r + 1)).toBe(false);
    }
  });
  it('le portail est au centre, traversable et ne bloque pas les tirs', () => {
    const c = map.worldToTile(1000, 560);
    expect(map.tileAt(c.col, c.row)?.name).toBe('portail');
    expect(map.isSolid(c.col, c.row)).toBe(false);
    expect(map.blocksShots(c.col, c.row)).toBe(false);
  });
  it('les caisses bloquent les tirs', () => {
    let found = false;
    map.forEachTile((col, row, d) => {
      if (d.name === 'caisse') {
        found = true;
        expect(map.blocksShots(col, row)).toBe(true);
      }
    });
    expect(found).toBe(true);
  });
  it("d'une trappe à l'autre, un chemin existe (aucune zone fermée)", () => {
    const sp = spawnPoints(map);
    const start = map.worldToTile(sp[0]!.x, sp[0]!.y);
    const seen = new Set([start.row * map.cols + start.col]);
    const todo = [start];
    while (todo.length) {
      const { col, row } = todo.pop()!;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = col + dc;
        const nr = row + dr;
        const k = nr * map.cols + nc;
        if (!map.isSolid(nc, nr) && !seen.has(k)) {
          seen.add(k);
          todo.push({ col: nc, row: nr });
        }
      }
    }
    for (const p of sp) {
      const t = map.worldToTile(p.x, p.y);
      expect(seen.has(t.row * map.cols + t.col)).toBe(true);
    }
  });
  it('mirrorQuarter donne la bonne taille', () => {
    expect(mirrorQuarter(['ab', 'cd'])).toEqual(['abba', 'cddc', 'cddc', 'abba']);
  });
});

describe('World', () => {
  it('ajout et retrait différés', () => {
    const w = new World<{ id: number; category: string; x: number; y: number; alive: boolean }>();
    const e = w.add({ id: w.newId(), category: 'balle', x: 0, y: 0, alive: true as boolean });
    expect(w.count('balle')).toBe(0);
    w.sweep();
    expect(w.count('balle')).toBe(1);
    e.alive = false;
    w.sweep();
    expect(w.count()).toBe(0);
  });
});

describe('Input', () => {
  function setup() {
    const handlers: Record<string, ((e: unknown) => void)[]> = {};
    const target = {
      addEventListener: (t: string, h: (e: unknown) => void) => ((handlers[t] ??= []).push(h)),
    } as unknown as Window;
    const input = new Input<'a' | 'b'>(
      ['a', 'b'],
      [
        { a: 'KeyW', b: 'KeyF' },
        { a: 'ArrowUp', b: 'Enter' },
      ],
      target,
    );
    const fire = (type: 'keydown' | 'keyup', code: string, repeat = false) =>
      handlers[type]!.forEach((h) => h({ code, repeat, preventDefault: () => undefined }));
    return { input, fire };
  }

  it('traduit les touches en actions, avec fronts montant et descendant', () => {
    const { input, fire } = setup();
    fire('keydown', 'KeyW');
    expect(input.isDown(0, 'a')).toBe(true);
    expect(input.pressed(0, 'a')).toBe(true);
    expect(input.isDown(1, 'a')).toBe(false);
    input.endTick();
    expect(input.pressed(0, 'a')).toBe(false);
    expect(input.isDown(0, 'a')).toBe(true);
    fire('keyup', 'KeyW');
    expect(input.released(0, 'a')).toBe(true);
    expect(input.isDown(0, 'a')).toBe(false);
  });

  it("refuse une touche déjà prise par l'autre joueur, et dit pourquoi", () => {
    const { input } = setup();
    const res = input.rebind(0, 'a', 'ArrowUp', { a: 'Haut' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain('joueur 2');
  });

  it('refuse un doublon chez le même joueur', () => {
    const { input } = setup();
    const res = input.rebind(0, 'a', 'KeyF');
    expect(res.ok).toBe(false);
  });

  it('refuse une touche réservée', () => {
    const { input } = setup();
    expect(input.rebind(0, 'a', 'Escape').ok).toBe(false);
  });

  it('accepte une touche libre et la prend en compte', () => {
    const { input, fire } = setup();
    expect(input.rebind(0, 'a', 'KeyX').ok).toBe(true);
    fire('keydown', 'KeyX');
    expect(input.isDown(0, 'a')).toBe(true);
    fire('keyup', 'KeyX');
    fire('keydown', 'KeyW');
    expect(input.isDown(0, 'a')).toBe(false);
  });

  it('remet les touches par défaut', () => {
    const { input } = setup();
    input.rebind(0, 'a', 'KeyX');
    input.resetBindings();
    expect(input.getBindings(0).a).toBe('KeyW');
  });

  it('capture la prochaine touche sans déclencher d\'action', () => {
    const { input, fire } = setup();
    let got = '';
    input.captureNextKey((c) => (got = c));
    fire('keydown', 'KeyW');
    expect(got).toBe('KeyW');
    expect(input.isDown(0, 'a')).toBe(false);
  });
});
