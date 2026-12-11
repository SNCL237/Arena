/**
 * Bots : ils commandent leur Commando avec les mêmes intentions qu'un humain au clavier
 * (8 directions, tirer, super) et ne voient que ce qu'un joueur voit à l'écran.
 * Aucune triche : la difficulté ne vient que des paramètres de comportement (`BOTS`, config.ts).
 *
 * Le bot décide à fréquence réduite (cible, destination, abri), avec un décalage d'un bot à
 * l'autre ; à chaque pas il ne fait que des calculs légers (tir, esquive, suivi du chemin).
 * Les chemins (A* sur la grille de l'arène) sont gardés et recalculés au plus ~3 fois par seconde.
 */
import { type GridCell, GridPath, type Rng, type TileMap } from '../engine';
import { BOTS, type BotLevel, type BotParams, CFG } from './config';
import type { Controller, Intent, Match, MatchPlayer } from './match';

/** Les 8 directions d'un clavier : (dx, dy) entiers et vecteur unitaire. */
const DIRS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
].map(([dx, dy]) => {
  const l = Math.hypot(dx!, dy!);
  return { dx: dx!, dy: dy!, ux: dx! / l, uy: dy! / l };
});

/** Délai minimal entre deux calculs de chemin (s). */
const REPATH = 0.3;
/** Écart toléré entre la ligne de tir et le centre de la cible (px). */
const HIT_TOLERANCE = CFG.player.hitRadius + CFG.weapon.bulletRadius - 5;
const MUZZLE = 22;

// ───────────────────────────── Grille de déplacement ─────────────────────────────

/**
 * Grille de déplacement des bots, tirée de la grille de collision : une case est praticable si
 * un Commando centré dessus ne touche aucun obstacle ; le portail (et ses abords) coûte cher.
 */
export class NavGrid {
  readonly path: GridPath;
  readonly tile: number;
  private danger: Uint8Array;
  private stamp: Uint32Array;
  private gen = 0;
  private queue: Int32Array;

  constructor(readonly map: TileMap) {
    this.tile = map.tileSize;
    const { cols, rows } = map;
    const reach = Math.ceil(CFG.player.size / 2 / map.tileSize);
    const portal = (c: number, r: number): boolean => map.tileAt(c, r)?.name === 'portail';
    this.danger = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let d = 0;
        if (portal(c, r)) d = 2;
        else if (portal(c + 1, r) || portal(c - 1, r) || portal(c, r + 1) || portal(c, r - 1)) d = 1;
        this.danger[r * cols + c] = d;
      }
    }
    const clear = (c: number, r: number): boolean => {
      for (let dr = -reach; dr <= reach; dr++) for (let dc = -reach; dc <= reach; dc++) if (map.isSolid(c + dc, r + dr)) return false;
      return true;
    };
    // On ne garde que la grande zone d'un seul tenant : une petite poche fermée (coin entre deux
    // caisses) serait un piège pour « la case praticable la plus proche ».
    const main = largestRegion(cols, rows, clear);
    this.path = new GridPath(cols, rows, (c, r) => main[r * cols + c] === 1, (c, r) => [1, 4, 25][this.danger[r * cols + c]!]!);
    this.stamp = new Uint32Array(cols * rows);
    this.queue = new Int32Array(cols * rows);
  }

  cellOf(x: number, y: number): GridCell {
    return { col: Math.floor(x / this.tile), row: Math.floor(y / this.tile) };
  }

  centerX(c: GridCell): number {
    return (c.col + 0.5) * this.tile;
  }
  centerY(c: GridCell): number {
    return (c.row + 0.5) * this.tile;
  }

  walkable(c: GridCell): boolean {
    return this.path.isWalkable(c.col, c.row);
  }

  /** Zone dangereuse (portail ou ses abords). */
  isDanger(c: GridCell): boolean {
    return this.map.inBounds(c.col, c.row) && this.danger[c.row * this.map.cols + c.col]! > 0;
  }

  /** On peut aller en ligne droite d'un point à l'autre sans quitter les cases praticables. */
  lineWalkable(x0: number, y0: number, x1: number, y1: number): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (!this.path.isWalkable(Math.floor((x0 + (x1 - x0) * t) / this.tile), Math.floor((y0 + (y1 - y0) * t) / this.tile))) return false;
    }
    return true;
  }

  /** Parcours en largeur depuis `start` : première case praticable acceptée, ou null. */
  search(start: GridCell, maxCells: number, accept: (c: GridCell) => boolean): GridCell | null {
    const { cols } = this.map;
    if (!this.walkable(start)) return null;
    const gen = ++this.gen;
    let head = 0;
    let tail = 0;
    this.queue[tail++] = start.row * cols + start.col;
    this.stamp[start.row * cols + start.col] = gen;
    const cell = { col: 0, row: 0 };
    while (head < tail && head < maxCells) {
      const i = this.queue[head++]!;
      cell.col = i % cols;
      cell.row = (i - cell.col) / cols;
      if (accept(cell)) return { col: cell.col, row: cell.row };
      for (const d of DIRS) {
        if (d.dx !== 0 && d.dy !== 0) continue;
        const nc = cell.col + d.dx;
        const nr = cell.row + d.dy;
        if (!this.path.isWalkable(nc, nr)) continue;
        const n = nr * cols + nc;
        if (this.stamp[n] === gen) continue;
        this.stamp[n] = gen;
        this.queue[tail++] = n;
      }
    }
    return null;
  }
}

/** Cases de la plus grande zone praticable d'un seul tenant (1), les autres à 0. */
function largestRegion(cols: number, rows: number, ok: (c: number, r: number) => boolean): Uint8Array {
  const label = new Int32Array(cols * rows).fill(-1);
  const stack: number[] = [];
  let best = -1;
  let bestSize = 0;
  let id = 0;
  for (let i = 0; i < cols * rows; i++) {
    if (label[i] !== -1 || !ok(i % cols, Math.floor(i / cols))) continue;
    let size = 0;
    label[i] = id;
    stack.push(i);
    while (stack.length) {
      const k = stack.pop()!;
      size++;
      const c = k % cols;
      const r = (k - c) / cols;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = c + dc;
        const nr = r + dr;
        const n = nr * cols + nc;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || label[n] !== -1 || !ok(nc, nr)) continue;
        label[n] = id;
        stack.push(n);
      }
    }
    if (size > bestSize) {
      bestSize = size;
      best = id;
    }
    id++;
  }
  const out = new Uint8Array(cols * rows);
  for (let i = 0; i < out.length; i++) out[i] = label[i] === best ? 1 : 0;
  return out;
}

const NAV = new WeakMap<TileMap, NavGrid>();

/** Grille de déplacement d'une arène (construite une fois, partagée par tous les bots). */
export function navFor(map: TileMap): NavGrid {
  let n = NAV.get(map);
  if (!n) {
    n = new NavGrid(map);
    NAV.set(map, n);
  }
  return n;
}

// ───────────────────────────── Perception (avec temps de réaction) ─────────────────────────────

interface Seen {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  alive: boolean;
}

const FIELDS = 6;

/** Ce que le bot a vu ces dernières fractions de seconde : il réagit à l'image d'il y a `reaction` s. */
class Memory {
  private size = 64;
  private times: Float64Array;
  private data: Float64Array;
  private head = -1;
  private count = 0;

  constructor(readonly players: number) {
    this.times = new Float64Array(this.size);
    this.data = new Float64Array(this.size * players * FIELDS);
  }

  record(t: number, list: readonly MatchPlayer[]): void {
    this.head = (this.head + 1) % this.size;
    this.count = Math.min(this.size, this.count + 1);
    this.times[this.head] = t;
    const base = this.head * this.players * FIELDS;
    for (const p of list) {
      const o = base + p.idx * FIELDS;
      this.data[o] = p.x;
      this.data[o + 1] = p.y;
      this.data[o + 2] = p.vx;
      this.data[o + 3] = p.vy;
      this.data[o + 4] = p.hp;
      this.data[o + 5] = p.alive ? 1 : 0;
    }
  }

  /** État du joueur `idx` tel que perçu au temps `t` avec un retard `delay`. */
  recall(t: number, delay: number, idx: number, out: Seen): void {
    let k = this.head;
    for (let n = 0; n < this.count - 1; n++) {
      if (this.times[k]! <= t - delay + 1e-9) break;
      k = (k - 1 + this.size) % this.size;
    }
    const o = (k * this.players + idx) * FIELDS;
    out.x = this.data[o]!;
    out.y = this.data[o + 1]!;
    out.vx = this.data[o + 2]!;
    out.vy = this.data[o + 3]!;
    out.hp = this.data[o + 4]!;
    out.alive = this.data[o + 5] === 1;
  }
}

// ───────────────────────────── Le bot ─────────────────────────────

export class BotController implements Controller {
  readonly kind = 'bot';
  readonly params: BotParams;
  private nav: NavGrid | null = null;
  private mem: Memory | null = null;
  private intent: Intent = { dx: 0, dy: 0, fire: false, superAttack: false };
  private t = 0;
  private decideT = 0;
  private target = -1;
  private seen: Seen = { x: 0, y: 0, vx: 0, vy: 0, hp: 0, alive: false };
  private tmp: Seen = { x: 0, y: 0, vx: 0, vy: 0, hp: 0, alive: false };
  private visible = false;
  private visibleSince = 0;
  private mode: 'fight' | 'cover' = 'fight';
  private goal: GridCell | null = null;
  private path: GridCell[] = [];
  private pathI = 0;
  private pathKey = -1;
  private repathT = 0;
  private pauseT = 0;
  private fireT = 0;
  private dodgeT = 0;
  private dodgeDir = 0;
  private judged = new Set<number>();
  private stuckT = 0;
  private lastX = 0;
  private lastY = 0;
  private nudgeT = 0;
  private nudgeDir = 0;
  private strafeT = 0;
  private strafeDir = -1;
  private aimX = 0;
  private aimY = 0;
  private distance = 0;

  constructor(
    readonly level: BotLevel,
    private rng: Rng,
    /** Place du bot : décale ses décisions par rapport aux autres bots. */
    private slot = 0,
  ) {
    this.params = BOTS[level];
    this.reset();
  }

  reset(): void {
    this.mem = null;
    this.t = 0;
    this.decideT = ((this.slot % 4) / 4) * this.params.decision;
    this.target = -1;
    this.visible = false;
    this.mode = 'fight';
    this.goal = null;
    this.path = [];
    this.pathKey = -1;
    this.repathT = 0;
    this.pauseT = 0;
    this.fireT = 0;
    this.dodgeT = 0;
    this.judged.clear();
    this.stuckT = 0;
    this.nudgeT = 0;
    this.strafeT = 0;
    this.distance = this.params.distance;
    this.newAimError();
  }

  /** Débogage : ce que fait le bot. */
  get label(): string {
    return `${this.mode}${this.target >= 0 ? ` → J${this.target + 1}` : ''}`;
  }

  think(m: Match, me: MatchPlayer, dt: number): Intent {
    this.nav ??= navFor(m.map);
    if (!this.mem || this.mem.players !== m.players.length) this.mem = new Memory(m.players.length);
    const p = this.params;
    this.t += dt;
    this.mem.record(this.t, m.players);
    this.repathT -= dt;
    this.pauseT -= dt;
    this.fireT -= dt;
    this.dodgeT -= dt;
    this.nudgeT -= dt;
    this.strafeT -= dt;

    const it = this.intent;
    it.dx = 0;
    it.dy = 0;
    it.fire = false;
    it.superAttack = false;

    this.decideT -= dt;
    if (this.decideT <= 0) {
      this.decide(m, me);
      this.decideT += p.decision * this.rng.range(0.85, 1.15);
    }

    const hasTarget = this.perceive(m, me);
    if (hasTarget && me.charge >= CFG.super.max && this.trySuper(m, me)) return it;
    if (hasTarget && this.tryFire(m, me)) return it;
    this.checkDodge(m, me);
    if (this.dodgeT > 0) {
      this.go(this.dodgeDir);
      return it;
    }
    this.move(m, me, dt);
    return it;
  }

  private go(i: number): void {
    const d = DIRS[i]!;
    this.intent.dx = d.dx;
    this.intent.dy = d.dy;
  }

  private newAimError(): void {
    // Somme de trois tirages : erreur le plus souvent faible, parfois forte.
    const g = (): number => (this.rng.next() + this.rng.next() + this.rng.next() - 1.5) * 1.15;
    this.aimX = g() * this.params.aimError;
    this.aimY = g() * this.params.aimError;
  }

  // ───────── Décisions (fréquence réduite) ─────────

  private decide(m: Match, me: MatchPlayer): void {
    const p = this.params;
    const mem = this.mem!;
    // Cible : la plus proche et visible, ou la plus affaiblie selon le niveau.
    let best = -1;
    let bestScore = Infinity;
    for (const q of m.players) {
      if (q.idx === me.idx) continue;
      mem.recall(this.t, p.reaction, q.idx, this.tmp);
      if (!this.tmp.alive) continue;
      const d = Math.hypot(this.tmp.x - me.x, this.tmp.y - me.y);
      const vis = m.map.sightClear(me.x, me.y, this.tmp.x, this.tmp.y);
      const score = d + (vis ? 0 : 450) + p.focusWeak * this.tmp.hp * 5 - (q.idx === this.target ? 80 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = q.idx;
      }
    }
    if (best !== this.target) {
      this.target = best;
      this.visible = false;
    }
    if (best < 0) {
      this.goal = null;
      return;
    }
    mem.recall(this.t, p.reaction, best, this.seen);

    // Petites hésitations : le bot paraît vivant.
    if (this.rng.chance(p.hesitation)) this.pauseT = this.rng.range(0.15, 0.45);
    this.distance = p.distance * this.rng.range(0.85, 1.15);

    // À court de munitions : à couvert derrière un obstacle (selon le niveau), le temps de recharger.
    if (this.mode === 'cover') {
      if (me.ammo >= Math.min(2, CFG.weapon.maxAmmo)) this.mode = 'fight';
    } else if (me.ammo < 1 && this.rng.chance(p.cover)) this.mode = 'cover';

    this.goal = (this.mode === 'cover' ? this.findCover(m, me) : null) ?? this.findSpot(m, me);
  }

  /** Place de tir : à bonne distance de la cible, alignée sur une des 8 directions, ligne dégagée, hors du portail. */
  private findSpot(m: Match, me: MatchPlayer): GridCell | null {
    const nav = this.nav!;
    const s = this.seen;
    let best: GridCell | null = null;
    let bestScore = Infinity;
    for (const d of DIRS) {
      for (const f of [1, 0.65, 1.3]) {
        const x = s.x - d.ux * this.distance * f;
        const y = s.y - d.uy * this.distance * f;
        const c = nav.cellOf(x, y);
        if (!nav.walkable(c) || nav.isDanger(c)) continue;
        const cx = nav.centerX(c);
        const cy = nav.centerY(c);
        if (!m.map.sightClear(cx, cy, s.x, s.y)) continue;
        const score = Math.hypot(cx - me.x, cy - me.y) + this.rng.range(0, 60);
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
        break;
      }
    }
    if (best) return best;
    return nav.path.nearestWalkable(Math.floor(s.x / nav.tile), Math.floor(s.y / nav.tile));
  }

  /** Abri : la case la plus proche d'où la cible ne nous voit pas. */
  private findCover(m: Match, me: MatchPlayer): GridCell | null {
    const nav = this.nav!;
    const s = this.seen;
    const start = nav.path.nearestWalkable(Math.floor(me.x / nav.tile), Math.floor(me.y / nav.tile));
    if (!start) return null;
    return nav.search(start, 900, (c) => {
      if (nav.isDanger(c)) return false;
      const cx = nav.centerX(c);
      const cy = nav.centerY(c);
      if (Math.hypot(cx - s.x, cy - s.y) < 160) return false;
      return !m.map.sightClear(cx, cy, s.x, s.y);
    });
  }

  // ───────── Perception de la cible (chaque pas, léger) ─────────

  private perceive(m: Match, me: MatchPlayer): boolean {
    if (this.target < 0) return false;
    this.mem!.recall(this.t, this.params.reaction, this.target, this.seen);
    if (!this.seen.alive) {
      this.target = -1;
      this.decideT = 0;
      return false;
    }
    const vis = m.map.sightClear(me.x, me.y, this.seen.x, this.seen.y);
    if (vis && !this.visible) this.visibleSince = this.t;
    this.visible = vis;
    return true;
  }

  /** Point visé : position perçue, plus le déplacement anticipé, plus l'erreur de visée. */
  private aimPoint(me: MatchPlayer, speed: number): { x: number; y: number; dist: number } {
    const s = this.seen;
    const dist = Math.hypot(s.x - me.x, s.y - me.y);
    const lead = (dist / speed + this.params.reaction) * this.params.lead;
    return { x: s.x + s.vx * lead + this.aimX, y: s.y + s.vy * lead + this.aimY, dist };
  }

  /** Meilleure des 8 directions pour toucher (x, y) : celle dont la ligne passe le plus près. */
  private bestRay(me: MatchPlayer, x: number, y: number, minAlong: number): { i: number; perp: number; along: number } {
    let bi = -1;
    let bp = Infinity;
    let ba = 0;
    const rx = x - me.x;
    const ry = y - me.y;
    DIRS.forEach((d, i) => {
      const along = rx * d.ux + ry * d.uy;
      if (along < minAlong) return;
      const perp = Math.abs(rx * d.uy - ry * d.ux);
      if (perp < bp) {
        bp = perp;
        bi = i;
        ba = along;
      }
    });
    return { i: bi, perp: bp, along: ba };
  }

  // ───────── Tir ─────────

  private tryFire(m: Match, me: MatchPlayer): boolean {
    const p = this.params;
    if (me.ammo < 1 || this.fireT > 0 || !this.visible || this.t - this.visibleSince < p.reaction) return false;
    const aim = this.aimPoint(me, CFG.weapon.bulletSpeed);
    if (aim.dist > p.range) return false;
    // Garder des munitions, sauf tir presque sûr.
    const sure = aim.dist < 220 || this.seen.hp <= CFG.weapon.damage;
    if (me.ammo - 1 < p.reserve && !sure) return false;
    const ray = this.bestRay(me, aim.x, aim.y, 40);
    if (ray.i < 0 || ray.perp > HIT_TOLERANCE) return false;
    // Ligne de tir dégagée : la balle irait réellement jusqu'au point visé.
    const d = DIRS[ray.i]!;
    if (!m.map.shotClear(me.x + d.ux * MUZZLE, me.y + d.uy * MUZZLE, me.x + d.ux * ray.along, me.y + d.uy * ray.along, CFG.weapon.bulletRadius)) return false;
    this.go(ray.i);
    this.intent.fire = true;
    this.fireT = p.fireDelay * this.rng.range(0.8, 1.3);
    this.newAimError();
    return true;
  }

  /** Super : au bon moment (cible proche et bien alignée) selon le niveau, sinon dès qu'il est prêt. */
  private trySuper(m: Match, me: MatchPlayer): boolean {
    const p = this.params;
    if (!this.visible || this.t - this.visibleSince < p.reaction) return false;
    const aim = this.aimPoint(me, CFG.super.speed);
    const maxDist = 650 - 290 * p.superSkill;
    if (aim.dist > maxDist) return false;
    const ray = this.bestRay(me, aim.x, aim.y, 30);
    if (ray.i < 0) return false;
    // Écart angulaire toléré : large pour un bot maladroit, serré pour un expert (cône du super : ±0,45 rad).
    const angle = Math.atan2(ray.perp, Math.max(1, ray.along));
    if (angle > 0.8 - 0.5 * p.superSkill) return false;
    if (p.superSkill >= 0.5 && !m.map.sightClear(me.x, me.y, aim.x, aim.y)) return false;
    this.go(ray.i);
    this.intent.superAttack = true;
    return true;
  }

  // ───────── Esquive ─────────

  private checkDodge(m: Match, me: MatchPlayer): void {
    if (this.dodgeT > 0) return;
    const p = this.params;
    if (this.judged.size > 400) this.judged.clear();
    for (const b of m.bullets) {
      if (!b.alive || b.harmless || (b.owner === me.idx && b.bounces === 0) || this.judged.has(b.id)) continue;
      // Une balle n'est « vue » qu'après le temps de réaction.
      if (CFG.weapon.bulletLife - b.life < p.reaction) continue;
      const rx = me.x - b.x;
      const ry = me.y - b.y;
      const v2 = b.vx * b.vx + b.vy * b.vy;
      const tc = (rx * b.vx + ry * b.vy) / v2;
      if (tc < 0 || tc > 0.7) continue;
      const ox = rx - b.vx * tc;
      const oy = ry - b.vy * tc;
      if (Math.hypot(ox, oy) > CFG.player.hitRadius + b.r + 14) continue;
      this.judged.add(b.id);
      if (!this.rng.chance(p.dodge)) continue;
      // Pas de côté, perpendiculaire à la balle, du côté où l'on est déjà.
      const sp = Math.sqrt(v2);
      let nx = -b.vy / sp;
      let ny = b.vx / sp;
      const side = ox * nx + oy * ny;
      if (side < 0 || (side === 0 && this.rng.chance(0.5))) {
        nx = -nx;
        ny = -ny;
      }
      const i = this.safeDir(me, nx, ny) ?? this.safeDir(me, -nx, -ny);
      if (i !== null) {
        this.dodgeDir = i;
        this.dodgeT = 0.2 + this.rng.range(0, 0.12);
      }
      return;
    }
  }

  /** Direction praticable la plus proche de (vx, vy), hors du portail ; null si aucune. */
  private safeDir(me: MatchPlayer, vx: number, vy: number): number | null {
    const nav = this.nav!;
    let best: number | null = null;
    let bestDot = 0.3;
    DIRS.forEach((d, i) => {
      const dot = d.ux * vx + d.uy * vy;
      if (dot <= bestDot) return;
      const c = nav.cellOf(me.x + d.ux * 34, me.y + d.uy * 34);
      if (!nav.walkable(c) || nav.isDanger(c)) return;
      bestDot = dot;
      best = i;
    });
    return best;
  }

  /** Direction de clavier la plus proche d'un vecteur (8 directions). */
  private steer(vx: number, vy: number): void {
    const ax = Math.abs(vx);
    const ay = Math.abs(vy);
    this.intent.dx = ax > 1 && ax > 0.414 * ay ? Math.sign(vx) : 0;
    this.intent.dy = ay > 1 && ay > 0.414 * ax ? Math.sign(vy) : 0;
  }

  private steerSafe(me: MatchPlayer, vx: number, vy: number): void {
    const len = Math.hypot(vx, vy);
    if (len < 1) return;
    const i = this.safeDir(me, vx / len, vy / len);
    if (i !== null) this.go(i);
  }

  // ───────── Déplacement ─────────

  private move(m: Match, me: MatchPlayer, dt: number): void {
    this.checkStuck(me, dt);
    if (this.nudgeT > 0) {
      this.go(this.nudgeDir);
      return;
    }
    if (this.pauseT > 0 && this.mode !== 'cover') return;
    const nav = this.nav!;
    const goal = this.goal;
    if (!goal) {
      this.strafe(me);
      return;
    }
    const key = goal.row * m.map.cols + goal.col;
    if (key !== this.pathKey && this.repathT <= 0) {
      const start = nav.path.nearestWalkable(Math.floor(me.x / nav.tile), Math.floor(me.y / nav.tile));
      const found = start && nav.path.find(start.col, start.row, goal.col, goal.row, 3000);
      this.path = found || [];
      this.pathI = 1;
      // Pas de chemin : on réessaiera au prochain créneau (et une nouvelle destination sera choisie).
      this.pathKey = found ? key : -1;
      this.repathT = REPATH;
      if (!found) this.decideT = Math.min(this.decideT, REPATH);
    }
    const path = this.path;
    while (this.pathI < path.length && Math.hypot(nav.centerX(path[this.pathI]!) - me.x, nav.centerY(path[this.pathI]!) - me.y) < 12) this.pathI++;
    if (this.pathI >= path.length) {
      if (path.length === 0 && Math.hypot(nav.centerX(goal) - me.x, nav.centerY(goal) - me.y) > 20) {
        // Pas de chemin (cible inaccessible) : on se rapproche comme on peut, sans insister.
        this.steerSafe(me, nav.centerX(goal) - me.x, nav.centerY(goal) - me.y);
        return;
      }
      this.engage(me);
      return;
    }
    // Raccourci : on vise le point du chemin le plus lointain atteignable en ligne droite (trajectoire plus naturelle).
    for (let k = Math.min(this.pathI + 4, path.length - 1); k > this.pathI; k--) {
      if (nav.lineWalkable(me.x, me.y, nav.centerX(path[k]!), nav.centerY(path[k]!))) {
        this.pathI = k;
        break;
      }
    }
    const wp = path[this.pathI]!;
    this.steer(nav.centerX(wp) - me.x, nav.centerY(wp) - me.y);
  }

  /** Arrivé : garder la distance de combat et s'aligner sur la cible pour pouvoir tirer. */
  private engage(me: MatchPlayer): void {
    if (this.mode === 'cover' || this.target < 0 || !this.visible) {
      if (this.mode !== 'cover') this.strafe(me);
      return;
    }
    const s = this.seen;
    const dx = s.x - me.x;
    const dy = s.y - me.y;
    const dist = Math.hypot(dx, dy);
    if (dist < this.distance * 0.55) {
      this.steerSafe(me, -dx, -dy);
      return;
    }
    if (dist > this.distance * 1.5) {
      this.decideT = Math.min(this.decideT, 0.05);
      this.steerSafe(me, dx, dy);
      return;
    }
    const aim = this.aimPoint(me, CFG.weapon.bulletSpeed);
    const ray = this.bestRay(me, aim.x, aim.y, 40);
    if (ray.i >= 0 && ray.perp > 6) {
      // Glisser perpendiculairement à la ligne de tir pour aligner la cible.
      const d = DIRS[ray.i]!;
      const ox = aim.x - me.x - d.ux * ray.along;
      const oy = aim.y - me.y - d.uy * ray.along;
      this.steerSafe(me, ox, oy);
      return;
    }
    if (me.ammo < 1) this.strafe(me);
  }

  /** Petits pas de côté ou arrêt, au hasard : on n'est jamais une cible immobile trop longtemps. */
  private strafe(me: MatchPlayer): void {
    if (this.strafeT <= 0) {
      this.strafeT = this.rng.range(0.3, 0.8);
      this.strafeDir = this.rng.chance(0.4) ? -1 : this.rng.int(0, 7);
    }
    if (this.strafeDir < 0) return;
    const d = DIRS[this.strafeDir]!;
    const i = this.safeDir(me, d.ux, d.uy);
    if (i === null) this.strafeT = 0;
    else this.go(i);
  }

  /** Bloqué contre un obstacle ? Pas de côté au hasard et nouveau chemin. */
  private checkStuck(me: MatchPlayer, dt: number): void {
    this.stuckT += dt;
    if (this.stuckT < 0.4) return;
    const moved = Math.hypot(me.x - this.lastX, me.y - this.lastY);
    const wanted = this.goal !== null && this.pauseT <= 0 && this.pathI < this.path.length;
    if (wanted && moved < 10) {
      const i = this.rng.int(0, 7);
      this.nudgeDir = this.safeDir(me, DIRS[i]!.ux, DIRS[i]!.uy) ?? i;
      this.nudgeT = 0.25;
      this.pathKey = -1;
      this.repathT = 0;
    }
    this.stuckT = 0;
    this.lastX = me.x;
    this.lastY = me.y;
  }
}
