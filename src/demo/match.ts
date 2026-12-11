/**
 * La partie elle-même, sans affichage ni son : joueurs, balles, portail, manches.
 * Rien ici ne touche au navigateur : la partie peut tourner sans rendu (tests, équilibrage).
 * La scène de jeu (play.ts) écoute les événements pour jouer les sons et les effets.
 *
 * Chaque joueur est commandé par un `Controller` : un humain (clavier) ou un bot.
 * Les deux donnent les mêmes intentions (8 directions, tirer, super) : la partie ne fait
 * aucune différence entre eux.
 */
import { type Entity, SpatialGrid, type TileMap, World, circleCircle, lerp, reflect, segmentVsCircle } from '../engine';
import { spawnPoints } from './arena';
import { CFG } from './config';

/** Ce qu'un joueur veut faire pendant un pas : exactement ce que permet un clavier. */
export interface Intent {
  /** -1, 0 ou 1 sur chaque axe : 8 directions. */
  dx: number;
  dy: number;
  /** Appui sur « tirer » pendant ce pas. */
  fire: boolean;
  /** Appui sur « super » pendant ce pas. */
  superAttack: boolean;
}

export const IDLE: Readonly<Intent> = { dx: 0, dy: 0, fire: false, superAttack: false };

/** Contrôleur commun aux humains et aux bots. */
export interface Controller {
  readonly kind: 'human' | 'bot';
  /** Appelé à chaque pas de combat (jamais en pause, ni pendant les comptes à rebours). */
  think(match: Match, me: MatchPlayer, dt: number): Intent;
  /** Nouvelle manche. */
  reset?(): void;
}

export interface MatchPlayer extends Entity {
  category: 'player';
  /** Place du joueur (0 à 3) : sert aussi d'identifiant de tireur. */
  idx: number;
  vx: number;
  vy: number;
  /** Direction de tir = dernière direction de déplacement (unitaire). */
  fx: number;
  fy: number;
  hp: number;
  ammo: number;
  reload: number;
  charge: number;
  invuln: number;
  flash: number;
  aiming: boolean;
  pipPulse: number;
  superReady: boolean;
  /** Dans le portail : temps avant les prochains dégâts. */
  portalT: number;
  inPortal: boolean;
}

export interface Bullet extends Entity {
  category: 'bullet';
  vx: number;
  vy: number;
  r: number;
  /** Place du tireur, -1 pour les balles du test de charge. */
  owner: number;
  damage: number;
  bounces: number;
  life: number;
  harmless: boolean;
  isSuper: boolean;
  maxBounces: number;
}

type Ent = MatchPlayer | Bullet;

/** Ce que la partie signale à l'affichage (sons, particules, secousses). Tout est facultatif. */
export interface MatchEvents {
  shoot?(p: MatchPlayer): void;
  empty?(p: MatchPlayer): void;
  superAttack?(p: MatchPlayer): void;
  reloadFull?(p: MatchPlayer): void;
  superReady?(p: MatchPlayer): void;
  hit?(p: MatchPlayer, b: Bullet, shooter: MatchPlayer | undefined, nx: number, ny: number): void;
  burn?(p: MatchPlayer, damage: number): void;
  kill?(p: MatchPlayer, nx: number, ny: number): void;
  /** Balle qui rebondit (`bounced`) ou s'écrase sur un mur ; `angle` = normale du mur. */
  wall?(b: Bullet, angle: number, bounced: boolean): void;
  cancel?(a: Bullet, b: Bullet, x: number, y: number): void;
}

const SQ = Math.SQRT1_2;

/**
 * Trappes de l'arène : [haut-gauche, haut-droite, bas-gauche, bas-droite].
 * À 2 joueurs : la diagonale (positions opposées) ; à 3 et 4 : les autres coins.
 */
export const SPAWN_ORDER: readonly number[] = [0, 3, 1, 2];

/**
 * Règle de fin de manche, chacun pour soi.
 * Renvoie la place du gagnant, -1 pour une manche nulle, ou null si la manche continue.
 * - le dernier debout gagne ; personne debout : nulle ;
 * - temps écoulé : le survivant qui a le plus de vie gagne ; égalité en tête : nulle.
 */
export function roundOutcome(players: readonly { alive: boolean; hp: number }[], timeUp: boolean): number | null {
  const alive: number[] = [];
  players.forEach((p, i) => {
    if (p.alive) alive.push(i);
  });
  if (alive.length === 0) return -1;
  if (alive.length === 1) return alive[0]!;
  if (!timeUp) return null;
  let best = -Infinity;
  for (const i of alive) best = Math.max(best, players[i]!.hp);
  const leaders = alive.filter((i) => Math.abs(players[i]!.hp - best) < 0.5);
  return leaders.length === 1 ? leaders[0]! : -1;
}

/** Gagnant de la partie (place), ou -1 tant que personne n'a assez de manches. */
export function matchWinner(wins: readonly number[], roundsToWin: number = CFG.match.roundsToWin): number {
  return wins.findIndex((w) => w >= roundsToWin);
}

/**
 * Joue une manche entière sans affichage (tests, équilibrage) : compte à rebours, puis combat
 * jusqu'au dernier debout ou à la fin du temps. Renvoie le résultat (place du gagnant ou -1).
 */
export function playRound(match: Match, dt = 1 / 60): number {
  match.setupRound();
  for (let t = 0; t < CFG.match.countdown + 0.45; t += dt) match.step(dt, false);
  const steps = Math.ceil((CFG.match.roundTime + 1) / dt);
  for (let i = 0; i < steps; i++) {
    match.step(dt, true);
    const o = match.outcome();
    if (o !== null) return o;
  }
  return -1;
}

export class Match {
  readonly world = new World<Ent>();
  private grid = new SpatialGrid<Bullet>(48);
  private near: Bullet[] = [];
  players: MatchPlayer[] = [];
  readonly wins: number[];
  roundTime: number = CFG.match.roundTime;
  /** Temps de combat écoulé dans la manche (s). */
  time = 0;
  /** Temps passé dans les bots, en ms par pas (moyenne glissante) et maximum récent. */
  aiMs = 0;
  aiPeak = 0;

  constructor(
    readonly map: TileMap,
    readonly controllers: readonly Controller[],
    public events: MatchEvents = {},
  ) {
    this.wins = controllers.map(() => 0);
  }

  get bullets(): readonly Bullet[] {
    return this.world.of('bullet') as readonly Bullet[];
  }

  /** Nouvelle manche : chacun sur sa trappe, plein de vie et de munitions, tourné vers le centre. */
  setupRound(): void {
    this.world.clear();
    const sp = spawnPoints(this.map);
    const cx = this.map.width / 2;
    const cy = this.map.height / 2;
    this.players = this.controllers.map((_c, idx) => {
      const p = sp[SPAWN_ORDER[idx] ?? idx] ?? { x: 100 + idx * 60, y: 100 };
      const pl: MatchPlayer = {
        id: this.world.newId(),
        category: 'player',
        alive: true,
        x: p.x,
        y: p.y,
        idx,
        vx: 0,
        vy: 0,
        fx: p.x < cx ? SQ : -SQ,
        fy: p.y < cy ? SQ : -SQ,
        hp: CFG.player.hp,
        ammo: CFG.weapon.maxAmmo,
        reload: 0,
        charge: 0,
        invuln: CFG.player.spawnProtection,
        flash: 0,
        aiming: false,
        pipPulse: 0,
        superReady: false,
        portalT: 0,
        inPortal: false,
      };
      return this.world.add(pl);
    });
    this.world.sweep();
    for (const c of this.controllers) c.reset?.();
    this.roundTime = CFG.match.roundTime;
    this.time = 0;
  }

  /** Résultat de la manche en cours (voir `roundOutcome`). */
  outcome(): number | null {
    return roundOutcome(this.players, this.roundTime <= 0);
  }

  /** Avance d'un pas. `live` : combat en cours (sinon les joueurs ne commandent rien). */
  step(dt: number, live: boolean): void {
    if (live) {
      this.roundTime -= dt;
      this.time += dt;
    }
    let ai = 0;
    for (const p of this.players) {
      if (!p.alive) continue;
      let intent: Intent = IDLE;
      if (live) {
        const c = this.controllers[p.idx]!;
        if (c.kind === 'bot') {
          const t0 = performance.now();
          intent = c.think(this, p, dt);
          ai += performance.now() - t0;
        } else intent = c.think(this, p, dt);
      }
      this.updatePlayer(p, dt, live, intent);
    }
    this.aiMs += (ai - this.aiMs) * 0.05;
    this.aiPeak = Math.max(ai, this.aiPeak * 0.995);
    this.updateBullets(dt);
    this.cancelBullets();
    this.world.sweep();
  }

  private updatePlayer(p: MatchPlayer, dt: number, live: boolean, it: Intent): void {
    const { map, events } = this;
    p.invuln = Math.max(0, p.invuln - dt);
    p.flash = Math.max(0, p.flash - dt);
    p.pipPulse = Math.max(0, p.pipPulse - dt * 4);

    // Recharge des munitions, une charge à la fois.
    if (p.ammo < CFG.weapon.maxAmmo) {
      p.reload += dt;
      if (p.reload >= CFG.weapon.reloadTime) {
        p.reload = 0;
        p.ammo++;
        p.pipPulse = 1;
        if (p.ammo === CFG.weapon.maxAmmo) events.reloadFull?.(p);
      }
    }

    const dx = Math.sign(it.dx);
    const dy = Math.sign(it.dy);
    // Le joueur tire dans la direction où il va : pas de visée à l'arrêt, on tire en bougeant.
    p.aiming = false;
    if ((dx !== 0 || dy !== 0) && live) {
      const len = Math.hypot(dx, dy);
      p.fx = dx / len;
      p.fy = dy / len;
    }
    const moving = live && (dx !== 0 || dy !== 0);
    const len = Math.hypot(dx, dy) || 1;
    const tx = moving ? (dx / len) * CFG.player.maxSpeed : 0;
    const ty = moving ? (dy / len) * CFG.player.maxSpeed : 0;
    const k = Math.min(1, CFG.player.accel * dt);
    p.vx = lerp(p.vx, tx, k);
    p.vy = lerp(p.vy, ty, k);

    // Déplacement avec glissement le long des murs.
    const half = CFG.player.size / 2;
    const rect = { x: p.x - half, y: p.y - half, w: CFG.player.size, h: CFG.player.size };
    const res = map.moveRect(rect, p.vx * dt, p.vy * dt);
    if (res.hitX) p.vx = 0;
    if (res.hitY) p.vy = 0;
    p.x = rect.x + half;
    p.y = rect.y + half;

    // Portail rouge : il brûle à l'entrée, puis à intervalle régulier tant qu'on y reste.
    const { col, row } = map.worldToTile(p.x, p.y);
    const inPortal = map.tileAt(col, row)?.name === 'portail';
    if (inPortal && live) {
      p.portalT -= dt;
      if (!p.inPortal || p.portalT <= 0) {
        p.portalT = CFG.portal.interval;
        this.burnPlayer(p, CFG.portal.damage);
      }
    }
    p.inPortal = inPortal;
    if (!p.alive || !live) return;

    // Tir : immédiat à l'appui, sans s'arrêter.
    if (it.fire) {
      if (p.ammo >= 1) {
        p.ammo--;
        if (p.ammo === CFG.weapon.maxAmmo - 1) p.reload = 0;
        this.spawnBullet(p, Math.atan2(p.fy, p.fx), CFG.weapon.damage, CFG.weapon.bulletSpeed, false);
        p.vx -= p.fx * CFG.weapon.recoil;
        p.vy -= p.fy * CFG.weapon.recoil;
        events.shoot?.(p);
      } else events.empty?.(p);
    }

    // Super : éventail de cinq balles.
    if (it.superAttack && p.charge >= CFG.super.max) {
      p.charge = 0;
      p.superReady = false;
      const base = Math.atan2(p.fy, p.fx);
      for (let i = 0; i < CFG.super.bullets; i++) {
        const t = i / (CFG.super.bullets - 1) - 0.5;
        this.spawnBullet(p, base + t * CFG.super.cone, CFG.super.damage, CFG.super.speed, true);
      }
      events.superAttack?.(p);
    }
  }

  private spawnBullet(p: MatchPlayer, angle: number, damage: number, speed: number, isSuper: boolean): void {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    this.world.add<Bullet>({
      id: this.world.newId(),
      category: 'bullet',
      alive: true,
      x: p.x + c * 22,
      y: p.y + s * 22,
      vx: c * speed,
      vy: s * speed,
      r: CFG.weapon.bulletRadius * (isSuper ? 0.9 : 1),
      owner: p.idx,
      damage,
      bounces: 0,
      life: CFG.weapon.bulletLife,
      harmless: false,
      isSuper,
      maxBounces: CFG.weapon.bounces,
    });
  }

  /** Test de charge : 300 balles inoffensives depuis le centre. `rand` donne un nombre dans [0, 1). */
  stress(rand: () => number): void {
    for (let i = 0; i < 300; i++) {
      const a = rand() * Math.PI * 2;
      const sp = 200 + rand() * 400;
      this.world.add<Bullet>({
        id: this.world.newId(),
        category: 'bullet',
        alive: true,
        x: this.map.width / 2,
        y: this.map.height / 2,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 4,
        owner: -1,
        damage: 0,
        bounces: 0,
        life: 6,
        harmless: true,
        isSuper: false,
        maxBounces: 4,
      });
    }
  }

  private updateBullets(dt: number): void {
    const { map, events } = this;
    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.alive = false;
        continue;
      }
      let remaining = dt;
      // Un tir peut rebondir plusieurs fois dans le même pas : on consomme le trajet par morceaux.
      for (let guard = 0; guard < 4 && remaining > 1e-6 && b.alive; guard++) {
        const x1 = b.x + b.vx * remaining;
        const y1 = b.y + b.vy * remaining;
        const wall = map.sweepShot(b.x, b.y, x1, y1, b.r);

        // Joueur touché avant le mur ? Chacun pour soi : toute balle blesse tous les autres.
        let pHit: { p: MatchPlayer; t: number } | null = null;
        if (!b.harmless) {
          for (const p of this.players) {
            if (!p.alive || p.invuln > 0) continue;
            if (p.idx === b.owner && b.bounces === 0) continue;
            const h = segmentVsCircle(b.x, b.y, x1, y1, { x: p.x, y: p.y, r: CFG.player.hitRadius + b.r });
            if (h && (!pHit || h.t < pHit.t)) pHit = { p, t: h.t };
          }
        }

        if (pHit && (!wall || pHit.t <= wall.t)) {
          this.hitPlayer(pHit.p, b);
          b.alive = false;
          break;
        }

        if (!wall) {
          b.x = x1;
          b.y = y1;
          break;
        }

        // Impact sur un mur : rebond ou disparition.
        b.x = wall.x + wall.nx * 0.05;
        b.y = wall.y + wall.ny * 0.05;
        remaining *= 1 - wall.t;
        const ang = Math.atan2(wall.ny, wall.nx);
        if (b.bounces < b.maxBounces) {
          const v = reflect(b.vx, b.vy, wall.nx, wall.ny);
          b.vx = v.x;
          b.vy = v.y;
          b.bounces++;
          events.wall?.(b, ang, true);
        } else {
          b.alive = false;
          events.wall?.(b, ang, false);
        }
      }
    }
  }

  /** Deux tirs de joueurs différents qui se croisent s'annulent : on peut se défendre en tirant. */
  private cancelBullets(): void {
    const bullets = this.bullets;
    if (bullets.length < 2) return;
    this.grid.clear();
    for (const b of bullets) if (b.alive && !b.harmless) this.grid.insert(b, b.x, b.y, b.r);
    const near = this.near;
    for (const b of bullets) {
      if (!b.alive || b.harmless) continue;
      near.length = 0;
      this.grid.query(b.x, b.y, b.r + 2, near);
      for (const o of near) {
        if (o === b || !o.alive || !b.alive || o.owner === b.owner) continue;
        if (circleCircle({ x: b.x, y: b.y, r: b.r + 1 }, { x: o.x, y: o.y, r: o.r + 1 })) {
          b.alive = false;
          o.alive = false;
          this.events.cancel?.(b, o, (b.x + o.x) / 2, (b.y + o.y) / 2);
        }
      }
    }
  }

  private hitPlayer(p: MatchPlayer, b: Bullet): void {
    const shooter = b.owner >= 0 ? this.players[b.owner] : undefined;
    const speed = Math.hypot(b.vx, b.vy) || 1;
    const nx = b.vx / speed;
    const ny = b.vy / speed;

    p.hp = Math.max(0, p.hp - b.damage);
    p.invuln = CFG.player.hitInvuln;
    p.flash = 0.14;
    p.vx += nx * CFG.weapon.knockback;
    p.vy += ny * CFG.weapon.knockback;
    p.charge = Math.min(CFG.super.max, p.charge + CFG.super.perDamageTaken);
    if (shooter && shooter !== p) shooter.charge = Math.min(CFG.super.max, shooter.charge + CFG.super.perHit);
    this.events.hit?.(p, b, shooter, nx, ny);
    this.checkSuperReady(p);
    if (shooter) this.checkSuperReady(shooter);
    if (p.hp <= 0) this.killPlayer(p, nx, ny);
  }

  /** Dégâts du portail (pas de tireur, pas de recul). */
  private burnPlayer(p: MatchPlayer, damage: number): void {
    p.hp = Math.max(0, p.hp - damage);
    p.charge = Math.min(CFG.super.max, p.charge + CFG.super.perDamageTaken * 0.3);
    this.events.burn?.(p, damage);
    this.checkSuperReady(p);
    if (p.hp <= 0) this.killPlayer(p, 0, 1);
  }

  private checkSuperReady(p: MatchPlayer): void {
    if (p.charge >= CFG.super.max && !p.superReady) {
      p.superReady = true;
      this.events.superReady?.(p);
    }
  }

  private killPlayer(p: MatchPlayer, nx: number, ny: number): void {
    p.alive = false;
    this.events.kill?.(p, nx, ny);
  }
}
