import {
  ButtonList,
  ConfirmBox,
  type Entity,
  drawHints,
  drawPanel,
  type Renderer,
  type Scene,
  SpatialGrid,
  World,
  circleCircle,
  lerp,
  reflect,
  segmentVsCircle,
} from '../engine';
import type { Shared } from './ctx';
import { CFG, COLORS, LOOKS } from './config';
import { CURRENT_ARENA, spawnPoints } from './arena';
import { CommandoView } from './commando';
import { drawChrono, drawGauge } from './hud';
import { THEME, readUi } from './ui';

interface Player extends Entity {
  category: 'player';
  idx: number;
  vx: number;
  vy: number;
  fx: number; // direction de visée (unitaire)
  fy: number;
  hp: number;
  ammo: number;
  reload: number;
  charge: number;
  invuln: number;
  flash: number;
  aiming: boolean;
  recoil: number;
  dust: number;
  pipPulse: number;
  superReady: boolean;
  /** Sprite animé du Commando. */
  view: CommandoView;
  /** Dans le portail : temps avant les prochains dégâts. */
  portalT: number;
  inPortal: boolean;
}

interface Bullet extends Entity {
  category: 'bullet';
  vx: number;
  vy: number;
  r: number;
  owner: number;
  damage: number;
  bounces: number;
  life: number;
  harmless: boolean;
  isSuper: boolean;
  maxBounces: number;
}

type Ent = Player | Bullet;
type Phase = 'countdown' | 'fight' | 'roundEnd' | 'matchEnd';

/** Échelle des textes d'annonce (pensés pour un écran de 540 px de haut). */
const UI = CFG.screen.h / 560;
const SQ = Math.SQRT1_2;

export class PlayScene implements Scene {
  private world = new World<Ent>();
  private grid = new SpatialGrid<Bullet>(48);
  private players: Player[] = [];
  private wins = [0, 0];
  private phase: Phase = 'countdown';
  /** Menu de pause ouvert (la simulation est figée). */
  private pause: { list: ButtonList; confirm: ConfirmBox; pending: 'restart' | 'menu' | null } | null = null;
  /** Compte à rebours de reprise après CONTINUER. */
  private resumeT = 0;
  private lastResumeN = 0;
  private endList = new ButtonList(
    [
      { id: 'rematch', label: 'REVANCHE' },
      { id: 'menu', label: 'MENU' },
    ],
    { cx: CFG.screen.w / 2, y: CFG.screen.h / 2 + 190, w: 340, h: 88, gap: 36, direction: 'row' },
  );
  private phaseT = 0;
  private roundTime = 0;
  private roundNo = 0;
  private lastCount = -1;
  private goT = 0;
  private banner = { text: '', sub: '', color: '#fff' };
  private time = 0;
  /** Un sprite par joueur, gardé d'une manche à l'autre. */
  private views: CommandoView[];
  /** Jauges : vie affichée avant le dernier coup, et délai avant qu'elle se résorbe. */
  private trail: number[] = [CFG.player.hp, CFG.player.hp];
  private trailHold: number[] = [0, 0];
  private lastHp: number[] = [CFG.player.hp, CFG.player.hp];

  constructor(private s: Shared) {
    this.views = s.sheets.map((sh) => new CommandoView(sh));
  }

  /** Toute entrée dans la scène commence une nouvelle partie (depuis le menu ou RECOMMENCER). */
  enter(): void {
    this.newMatch();
  }

  /** En quittant la partie, les bruits de pas s'arrêtent. */
  exit(): void {
    this.s.audio.stopLoops();
  }

  private newMatch(): void {
    this.pause = null;
    this.resumeT = 0;
    this.wins = [0, 0];
    this.roundNo = 0;
    this.endList.select('rematch');
    this.startCountdown();
  }

  /** Pause demandée de l'extérieur (fenêtre qui perd le focus). */
  requestPause(): void {
    if (!this.pause && this.phase !== 'matchEnd') this.openPause();
  }

  private openPause(): void {
    this.s.audio.play('confirm');
    this.resumeT = 0;
    this.pause = {
      list: new ButtonList(
        [
          { id: 'continue', label: 'CONTINUER' },
          { id: 'restart', label: 'RECOMMENCER' },
          { id: 'menu', label: 'MENU' },
        ],
        { cx: CFG.screen.w / 2, y: 470, w: 560, h: 100, gap: 26 },
      ),
      confirm: new ConfirmBox(),
      pending: null,
    };
  }

  private updatePause(dt: number): void {
    const pz = this.pause!;
    const { audio, nav } = this.s;
    const ui = readUi(this.s.input);
    if (pz.confirm.open) {
      const c = pz.confirm.update(dt, ui);
      if (c.moved) audio.play('menu');
      if (c.answer === 'yes') {
        audio.play('confirm');
        if (pz.pending === 'restart') nav.go('play');
        else nav.go('menu');
      } else if (c.answer === 'no') audio.play('back');
      return;
    }
    if (ui.back || this.s.input.padMenu().start || (this.s.input.rawPressed('KeyP') && !this.isBound('KeyP'))) {
      this.resume();
      return;
    }
    const res = pz.list.update(dt, ui);
    if (res.moved) audio.play('menu');
    if (res.activated === 'continue') this.resume();
    else if (res.activated === 'restart') {
      audio.play('confirm');
      pz.pending = 'restart';
      pz.confirm.show({ title: 'Recommencer ?', message: 'La partie en cours sera perdue.', yes: 'RECOMMENCER', no: 'ANNULER', danger: true }, CFG.screen.w / 2, 560);
    } else if (res.activated === 'menu') {
      audio.play('confirm');
      pz.pending = 'menu';
      pz.confirm.show({ title: 'Retour au menu ?', message: 'La partie en cours sera perdue.', yes: 'MENU', no: 'ANNULER', danger: true }, CFG.screen.w / 2, 560);
    }
  }

  /** CONTINUER : 3 secondes pour remettre les mains en place, puis la partie reprend. */
  private resume(): void {
    this.s.audio.play('back');
    this.pause = null;
    this.resumeT = 3;
    this.lastResumeN = 4;
  }

  private isBound(code: string): boolean {
    for (let p = 0; p < 2; p++) if (Object.values(this.s.input.getBindings(p)).includes(code)) return true;
    return false;
  }

  // ───────────────────────── Manches ─────────────────────────

  private setupRound(): void {
    const { map, fx } = this.s;
    this.world.clear();
    fx.clear();
    const sp = spawnPoints(map);
    // En duel on utilise la diagonale : haut-gauche contre bas-droite.
    const starts = [sp[0], sp[3]];
    this.players = starts.map((p, idx) => {
      const dirx = idx === 0 ? SQ : -SQ;
      const diry = idx === 0 ? SQ : -SQ;
      const pl: Player = {
        id: this.world.newId(),
        category: 'player',
        alive: true,
        x: p?.x ?? 100,
        y: p?.y ?? 100,
        idx,
        vx: 0,
        vy: 0,
        fx: dirx,
        fy: diry,
        hp: CFG.player.hp,
        ammo: CFG.weapon.maxAmmo,
        reload: 0,
        charge: 0,
        invuln: CFG.player.spawnProtection,
        flash: 0,
        aiming: false,
        recoil: 0,
        dust: 0,
        pipPulse: 0,
        superReady: false,
        view: this.views[idx]!,
        portalT: 0,
        inPortal: false,
      };
      pl.view.reset(dirx, diry);
      return this.world.add(pl);
    });
    this.world.sweep();
    this.roundTime = CFG.match.roundTime;
    this.trail = [CFG.player.hp, CFG.player.hp];
    this.lastHp = [CFG.player.hp, CFG.player.hp];
    this.trailHold = [0, 0];
  }

  private startCountdown(): void {
    this.roundNo++;
    this.setupRound();
    this.phase = 'countdown';
    this.phaseT = CFG.match.countdown + 0.6;
    this.lastCount = -1;
  }

  private endRound(winner: number): void {
    this.phase = 'roundEnd';
    this.phaseT = CFG.match.roundEndDelay;
    const { audio, game } = this.s;
    if (winner >= 0) {
      this.wins[winner] = (this.wins[winner] ?? 0) + 1;
      const look = LOOKS[winner]!;
      this.banner = { text: `Manche à ${look.name}`, sub: `${this.wins[0]} — ${this.wins[1]}`, color: look.color };
    } else {
      this.banner = { text: 'Égalité', sub: `${this.wins[0]} — ${this.wins[1]}`, color: COLORS.text };
    }
    for (const p of this.players) {
      if (p.idx === winner) p.view.victory();
      else if (p.alive) p.view.defeat();
    }
    audio.play('win');
    game.slowMo(0.3, 0.9);
    if (winner >= 0 && (this.wins[winner] ?? 0) >= CFG.match.roundsToWin) {
      const look = LOOKS[winner]!;
      this.banner = { text: `${look.name} remporte la partie`, sub: `${this.wins[0]} — ${this.wins[1]}`, color: look.color };
      this.phase = 'matchEnd';
      this.phaseT = 0;
    }
  }

  // ───────────────────────── Mise à jour ─────────────────────────

  update(dt: number): void {
    const { input, audio } = this.s;
    this.time += dt;
    this.s.debug.extra['balles'] = this.world.count('bullet');
    this.s.debug.extra['particules'] = this.s.fx.particleCount;
    this.players.forEach((p, i) => (this.s.debug.extra[`anim J${i + 1}`] = p.view.label));

    // Pause : menu ouvert, ou compte à rebours de reprise. La simulation est figée.
    if (this.pause) {
      audio.stopLoops();
      this.updatePause(dt);
      return;
    }
    if (this.resumeT > 0) {
      audio.stopLoops();
      this.resumeT -= dt;
      const n = Math.ceil(this.resumeT);
      if (n !== this.lastResumeN && n >= 1) audio.play('tick');
      if (this.resumeT <= 0) audio.play('go');
      this.lastResumeN = n;
      return;
    }
    const pauseKey = input.rawPressed('Escape') || input.padMenu().start || (input.rawPressed('KeyP') && !this.isBound('KeyP'));
    if (this.phase !== 'matchEnd' && pauseKey) {
      this.openPause();
      return;
    }

    // Outil de test de charge : F6 lance 300 balles inoffensives.
    if (input.rawPressed('F6')) this.stress();

    switch (this.phase) {
      case 'countdown': {
        this.phaseT -= dt;
        const n = Math.ceil(this.phaseT - 0.6);
        if (n !== this.lastCount) {
          this.lastCount = n;
          if (n >= 1 && n <= CFG.match.countdown) audio.play('tick');
          if (n === 0) audio.play('go');
        }
        if (this.phaseT <= 0.15) {
          this.phase = 'fight';
          this.goT = 0.6;
        }
        this.simulate(dt, false);
        return;
      }

      case 'fight':
        this.goT = Math.max(0, this.goT - dt);
        this.roundTime -= dt;
        this.simulate(dt, true);
        this.checkRoundEnd();
        return;

      case 'roundEnd':
        this.phaseT -= dt;
        this.simulate(dt, false);
        if (this.phaseT <= 0) this.startCountdown();
        return;

      case 'matchEnd':
        this.phaseT += dt;
        this.simulate(dt, false);
        if (this.phaseT > 1.0 && !this.s.nav.busy) {
          const ui = readUi(input);
          const res = this.endList.update(dt, ui);
          if (res.moved) audio.play('menu');
          if (res.activated === 'rematch') {
            audio.play('confirm');
            this.newMatch();
          } else if (res.activated === 'menu' || ui.back) {
            audio.play('back');
            this.s.nav.go('menu');
          }
        }
        return;
    }
  }

  private checkRoundEnd(): void {
    const alive = this.players.filter((p) => p.alive);
    if (alive.length === 0) this.endRound(-1);
    else if (alive.length === 1) this.endRound(alive[0]!.idx);
    else if (this.roundTime <= 0) {
      const [a, b] = this.players as [Player, Player];
      if (Math.abs(a.hp - b.hp) < 0.5) this.endRound(-1);
      else this.endRound(a.hp > b.hp ? 0 : 1);
    }
  }

  /** Avance tout : joueurs (si `live`), balles, effets. */
  private simulate(dt: number, live: boolean): void {
    for (const p of this.players) if (p.alive) this.updatePlayer(p, dt, live);
    for (const p of this.players) p.view.update(dt, p);
    this.updateTrail(dt);
    this.updateSteps();
    this.updateBullets(dt);
    this.cancelBullets();
    this.s.fx.update(dt);
    this.world.sweep();
  }

  private updatePlayer(p: Player, dt: number, live: boolean): void {
    const { input, map, fx, audio, r } = this.s;
    const look = LOOKS[p.idx]!;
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
        // Chargeur de nouveau plein : son de recharge complète.
        if (p.ammo === CFG.weapon.maxAmmo) this.s.audio.play('reloadFull');
      }
    }

    const dx = input.axis(p.idx, 'left', 'right');
    const dy = input.axis(p.idx, 'up', 'down');

    // Le joueur tire dans la direction où il va : pas de visée à l'arrêt, on tire en bougeant.
    p.aiming = false;

    // Direction : la dernière direction de déplacement est aussi celle du tir.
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

    // Poussière de course.
    const speed = Math.hypot(p.vx, p.vy);
    p.dust -= dt;
    if (speed > 120 && p.dust <= 0) {
      p.dust = 0.05;
      fx.burst(p.x - p.vx * 0.03, p.y + 8 - p.vy * 0.03, {
        count: 1,
        color: ['#5a6380', '#6b7599'],
        speed: 18,
        life: 0.3,
        size: 2.4,
        shape: 'circle',
        drag: 4,
      });
    }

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
    if (!p.alive) return;

    if (!live) return;

    // Tir : immédiat à l'appui, sans s'arrêter.
    if (input.pressed(p.idx, 'fire')) {
      if (p.ammo >= 1) {
        p.ammo--;
        if (p.ammo === CFG.weapon.maxAmmo - 1) p.reload = 0;
        this.spawnBullet(p, Math.atan2(p.fy, p.fx), CFG.weapon.damage, CFG.weapon.bulletSpeed, false);
        p.vx -= p.fx * CFG.weapon.recoil;
        p.vy -= p.fy * CFG.weapon.recoil;
        p.view.shoot();
        audio.play('shoot');
        r.shake(0.07);
        fx.burst(p.x + p.fx * 20, p.y + p.fy * 20, {
          count: 6,
          color: [look.glow, '#fff'],
          angle: Math.atan2(p.fy, p.fx),
          spread: 0.8,
          speed: 220,
          life: 0.18,
          size: 2.2,
          shape: 'streak',
        });
      } else {
        p.view.empty();
        audio.play('empty');
        fx.text(p.x, p.y - 26, 'Vide', COLORS.dim, 13, 0.5);
      }
    }

    // Super : éventail de cinq balles.
    if (input.pressed(p.idx, 'super') && p.charge >= CFG.super.max) {
      p.charge = 0;
      p.superReady = false;
      const base = Math.atan2(p.fy, p.fx);
      for (let i = 0; i < CFG.super.bullets; i++) {
        const t = i / (CFG.super.bullets - 1) - 0.5;
        this.spawnBullet(p, base + t * CFG.super.cone, CFG.super.damage, CFG.super.speed, true);
      }
      p.view.superAttack();
      audio.play('super');
      r.shake(0.35);
      r.punch(1.03);
      fx.ring(p.x, p.y, 14, 70, look.glow, 0.35, 4);
      fx.burst(p.x, p.y, { count: 22, color: [look.color, look.glow, '#fff'], speed: 260, life: 0.4, size: 2.6 });
      fx.text(p.x, p.y - 30, 'SUPER !', look.glow, 20, 0.9);
    }
  }

  private spawnBullet(p: Player, angle: number, damage: number, speed: number, isSuper: boolean): void {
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

  private stress(): void {
    const { rng, map } = this.s;
    for (let i = 0; i < 300; i++) {
      const a = rng.range(0, Math.PI * 2);
      this.world.add<Bullet>({
        id: this.world.newId(),
        category: 'bullet',
        alive: true,
        x: map.width / 2,
        y: map.height / 2,
        vx: Math.cos(a) * rng.range(200, 600),
        vy: Math.sin(a) * rng.range(200, 600),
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
    const { map, fx, audio, r } = this.s;
    for (const b of this.world.of('bullet') as readonly Bullet[]) {
      if (!b.alive) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.alive = false;
        continue;
      }
      const look = b.owner >= 0 ? LOOKS[b.owner]! : null;
      let remaining = dt;
      // Un tir peut rebondir plusieurs fois dans le même pas : on consomme le trajet par morceaux.
      for (let guard = 0; guard < 4 && remaining > 1e-6 && b.alive; guard++) {
        const x1 = b.x + b.vx * remaining;
        const y1 = b.y + b.vy * remaining;
        const wall = map.sweepShot(b.x, b.y, x1, y1, b.r);

        // Joueur touché avant le mur ?
        let pHit: { p: Player; t: number } | null = null;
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
        const col = look?.glow ?? '#ddd';
        const ang = Math.atan2(wall.ny, wall.nx);
        if (b.bounces < b.maxBounces) {
          const v = reflect(b.vx, b.vy, wall.nx, wall.ny);
          b.vx = v.x;
          b.vy = v.y;
          b.bounces++;
          fx.burst(b.x, b.y, { count: 5, color: [col, '#fff'], angle: ang, spread: 1.6, speed: 150, life: 0.2, size: 2, shape: 'streak' });
          if (!b.harmless) audio.play('bounce');
        } else {
          b.alive = false;
          fx.burst(b.x, b.y, { count: 8, color: [col, '#fff', '#9aa3c4'], angle: ang, spread: 2, speed: 180, life: 0.28, size: 2.4 });
          if (!b.harmless) {
            audio.play('wall');
            r.shake(0.03);
          }
        }
      }
      // Traînée courte de la couleur du tireur, pour savoir d'où vient un tir.
      if (b.alive && look && Math.random() < 0.9) {
        fx.burst(b.x, b.y, { count: 1, color: look.glow, speed: 6, life: 0.16, size: b.r * 0.8, shape: 'circle', drag: 6 });
      }
    }
  }

  /** Deux tirs adverses qui se croisent s'annulent : on peut se défendre en tirant. */
  private cancelBullets(): void {
    const { fx, audio } = this.s;
    const bullets = this.world.of('bullet') as readonly Bullet[];
    if (bullets.length < 2) return;
    this.grid.clear();
    for (const b of bullets) if (b.alive && !b.harmless) this.grid.insert(b, b.x, b.y, b.r);
    const near: Bullet[] = [];
    for (const b of bullets) {
      if (!b.alive || b.harmless) continue;
      near.length = 0;
      this.grid.query(b.x, b.y, b.r + 2, near);
      for (const o of near) {
        if (o === b || !o.alive || !b.alive || o.owner === b.owner) continue;
        if (circleCircle({ x: b.x, y: b.y, r: b.r + 1 }, { x: o.x, y: o.y, r: o.r + 1 })) {
          b.alive = false;
          o.alive = false;
          const mx = (b.x + o.x) / 2;
          const my = (b.y + o.y) / 2;
          fx.burst(mx, my, { count: 14, color: [LOOKS[b.owner]!.glow, LOOKS[o.owner]!.glow, '#fff'], speed: 220, life: 0.3, size: 2.4 });
          fx.ring(mx, my, 4, 22, '#fff', 0.2, 2);
          audio.play('cancel');
        }
      }
    }
  }

  private hitPlayer(p: Player, b: Bullet): void {
    const { fx, audio, r, game } = this.s;
    const look = LOOKS[p.idx]!;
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
    this.checkSuperReady(p);
    if (shooter) this.checkSuperReady(shooter);

    const own = shooter === p;
    fx.text(p.x, p.y - 22, own ? `-${b.damage} aïe !` : `-${b.damage}`, own ? COLORS.danger : '#fff', 18, 0.75);
    fx.burst(p.x, p.y, { count: 14, color: [look.color, look.glow, '#fff'], angle: Math.atan2(ny, nx), spread: 2.2, speed: 240, life: 0.35, size: 2.8 });
    fx.ring(p.x, p.y, 8, 30, '#fff', 0.18, 2.5);
    audio.play('hit');
    this.s.input.pads.rumble(this.s.input.padSlot(p.idx), 0.6, 140);
    r.shake(0.28);
    game.hitStop(0.045);

    if (p.hp <= 0) this.killPlayer(p, nx, ny);
    else p.view.hit();
  }

  /** Dégâts du portail (pas de tireur, pas de recul). */
  private burnPlayer(p: Player, damage: number): void {
    const { fx, audio, r } = this.s;
    p.hp = Math.max(0, p.hp - damage);
    p.charge = Math.min(CFG.super.max, p.charge + CFG.super.perDamageTaken * 0.3);
    this.checkSuperReady(p);
    fx.text(p.x, p.y - 30, `-${damage}`, COLORS.danger, 18, 0.7);
    fx.burst(p.x, p.y + 8, { count: 12, color: ['#ff3b4a', '#ff9a3c', '#ffd36a'], speed: 120, life: 0.45, size: 2.6, gravity: -120 });
    audio.play('burn');
    r.shake(0.12);
    if (p.hp <= 0) this.killPlayer(p, 0, 1);
    else p.view.hit();
  }

  private checkSuperReady(p: Player): void {
    if (p.charge >= CFG.super.max && !p.superReady) {
      p.superReady = true;
      this.s.audio.play('superReady');
      this.s.fx.text(p.x, p.y - 34, 'SUPER prêt', LOOKS[p.idx]!.glow, 14, 0.9);
    }
  }

  private killPlayer(p: Player, nx: number, ny: number): void {
    const { fx, audio, r, game } = this.s;
    const look = LOOKS[p.idx]!;
    p.alive = false;
    p.view.die();
    fx.burst(p.x, p.y, { count: 60, color: [look.color, look.glow, look.dark, '#fff'], speed: 380, life: 0.8, size: 4, drag: 2.2 });
    fx.burst(p.x, p.y, { count: 14, color: '#fff', angle: Math.atan2(ny, nx), spread: 1, speed: 420, life: 0.4, size: 2, shape: 'streak' });
    fx.ring(p.x, p.y, 10, 120, look.glow, 0.5, 5);
    fx.ring(p.x, p.y, 4, 70, '#fff', 0.3, 3);
    audio.play('boom');
    this.s.input.pads.rumble(this.s.input.padSlot(p.idx), 1, 420);
    r.shake(0.95);
    r.punch(1.07);
    r.flash(look.glow, 0.7);
    game.hitStop(0.14);
  }

  // ───────────────────────── Affichage ─────────────────────────

  render(r: Renderer, alpha: number): void {
    void alpha;
    const { fx, map, debug, game } = this.s;
    r.ctx.fillStyle = COLORS.bg;
    r.ctx.fillRect(0, 0, r.width, r.height);

    r.world((ctx) => {
      ctx.save();
      // L'arène occupe tout l'écran (monde de 2000 × 1120 px affiché sur 2020 × 1120).
      ctx.scale(r.width / map.width, r.height / map.height);
      this.drawArena(ctx);
      for (const p of this.players) if (p.alive) this.drawAim(ctx, p);
      for (const b of this.world.of('bullet') as readonly Bullet[]) this.drawBullet(ctx, b);
      for (const p of this.players) if (!p.alive) p.view.draw(ctx, p.x, p.y - 4, CFG.player.spriteScale);
      for (const p of [...this.players].filter((q) => q.alive).sort((a, b) => a.y - b.y)) this.drawPlayer(ctx, p);
      fx.draw(ctx);
      if (debug.colliders) this.drawColliders(ctx);
      ctx.restore();
    });

    this.drawHud(r);
    this.drawOverlay(r);
    debug.draw(r, game);
  }

  /** Décor : l'image de l'arène, ajustée à la grille, et la lueur vivante du portail. */
  private drawArena(ctx: CanvasRenderingContext2D): void {
    const { map, arenaImage } = this.s;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(arenaImage, 0, 0, map.width, map.height);
    // Le portail respire : halo additif qui pulse.
    const { x, y, rx, ry } = CURRENT_ARENA.portal;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.4);
    // Dégradé circulaire, puis aplati en ellipse comme le portail de l'image.
    ctx.translate(x, y);
    ctx.scale(rx / ry, 1);
    const r = ry;
    const g = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.25);
    g.addColorStop(0, `rgba(255,70,50,${0.05 + 0.07 * pulse})`);
    g.addColorStop(0.75, `rgba(255,60,60,${0.1 + 0.12 * pulse})`);
    g.addColorStop(1, 'rgba(255,40,40,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Ligne de visée avec aperçu du rebond : on voit où le tir va finir. */
  private drawAim(ctx: CanvasRenderingContext2D, p: Player): void {
    const { map } = this.s;
    const look = LOOKS[p.idx]!;
    const showFaint = this.phase === 'fight';
    ctx.save();
    ctx.strokeStyle = look.glow;
    ctx.lineWidth = p.aiming ? 2.5 : 1.5;
    ctx.globalAlpha = p.aiming ? 0.9 : showFaint ? 0.28 : 0;
    ctx.setLineDash(p.aiming ? [8, 7] : [3, 8]);
    ctx.lineDashOffset = -this.time * 40;
    let x = p.x + p.fx * 20;
    let y = p.y + p.fy * 20;
    let dx = p.fx;
    let dy = p.fy;
    const reach = p.aiming ? 700 : 150;
    let left = reach;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let seg = 0; seg <= CFG.weapon.bounces && left > 0; seg++) {
      const hit = map.sweepShot(x, y, x + dx * left, y + dy * left, 2);
      if (!hit) {
        ctx.lineTo(x + dx * left, y + dy * left);
        break;
      }
      ctx.lineTo(hit.x, hit.y);
      left -= hit.t * left;
      const v = reflect(dx, dy, hit.nx, hit.ny);
      dx = v.x;
      dy = v.y;
      x = hit.x + hit.nx * 0.05;
      y = hit.y + hit.ny * 0.05;
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawBullet(ctx: CanvasRenderingContext2D, b: Bullet): void {
    const look = b.owner >= 0 ? LOOKS[b.owner]! : null;
    const sp = Math.hypot(b.vx, b.vy) || 1;
    const tx = (b.vx / sp) * 16;
    const ty = (b.vy / sp) * 16;
    ctx.lineCap = 'round';
    ctx.strokeStyle = look ? look.color : '#cfd6f0';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = b.r * 1.5;
    ctx.beginPath();
    ctx.moveTo(b.x - tx, b.y - ty);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = look ? look.glow : '#fff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + (b.isSuper ? 0.5 : 0), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: Player): void {
    const look = LOOKS[p.idx]!;
    const half = CFG.player.size / 2;
    const blink = p.invuln > 0.15 && Math.floor(this.time * 18) % 2 === 0;

    // Ombre
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + half + 1, half * 0.9, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Commando animé (le clignotement signale la protection après l'apparition).
    ctx.save();
    ctx.globalAlpha = blink ? 0.5 : 1;
    p.view.draw(ctx, p.x, p.y - 4, CFG.player.spriteScale);
    ctx.restore();

    // Repère de forme (rond / triangle) : on reconnaît chaque joueur sans se fier à la couleur.
    const my = p.y - half - 37;
    ctx.fillStyle = look.glow;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (look.head === 'circle') ctx.arc(p.x - 21, my + 2, 3.5, 0, Math.PI * 2);
    else {
      ctx.moveTo(p.x - 21, my - 2);
      ctx.lineTo(p.x - 17, my + 5);
      ctx.lineTo(p.x - 25, my + 5);
      ctx.closePath();
    }
    ctx.stroke();
    ctx.fill();

    // Barre de vie au-dessus du joueur.
    const bw = 30;
    const by = p.y - half - 34;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(p.x - bw / 2 - 1, by - 1, bw + 2, 6);
    ctx.fillStyle = p.hp > 35 ? look.color : COLORS.danger;
    ctx.fillRect(p.x - bw / 2, by, (bw * p.hp) / CFG.player.hp, 4);

    // Munitions sous le joueur.
    for (let i = 0; i < CFG.weapon.maxAmmo; i++) {
      const px = p.x + (i - 1) * 9;
      const py = p.y + half + 19;
      const full = i < p.ammo;
      const filling = i === Math.floor(p.ammo) && p.ammo < CFG.weapon.maxAmmo;
      ctx.fillStyle = full ? look.glow : 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.arc(px, py, 3 + (full && i === p.ammo - 1 ? p.pipPulse * 1.5 : 0), 0, Math.PI * 2);
      ctx.fill();
      if (filling) {
        ctx.strokeStyle = look.glow;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, 5, -Math.PI / 2, -Math.PI / 2 + (p.reload / CFG.weapon.reloadTime) * Math.PI * 2);
        ctx.stroke();
      }
    }

    // Halo quand le super est prêt.
    if (p.charge >= CFG.super.max) {
      ctx.strokeStyle = look.glow;
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(this.time * 10);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 4, 32 + Math.sin(this.time * 10) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private drawColliders(ctx: CanvasRenderingContext2D): void {
    const { map } = this.s;
    ctx.lineWidth = 1;
    map.forEachTile((col, row, def) => {
      const t = map.tileRect(col, row);
      ctx.fillStyle = def.name === 'mur' ? 'rgba(0,255,136,0.28)' : def.name === 'caisse' ? 'rgba(255,220,0,0.32)' : 'rgba(255,40,70,0.3)';
      ctx.fillRect(t.x, t.y, t.w, t.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.strokeRect(t.x + 0.5, t.y + 0.5, t.w - 1, t.h - 1);
    });
    ctx.strokeStyle = '#ffee00';
    for (const p of this.players) {
      if (!p.alive) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, CFG.player.hitRadius, 0, Math.PI * 2);
      ctx.stroke();
      const h = CFG.player.size / 2;
      ctx.strokeRect(p.x - h, p.y - h, h * 2, h * 2);
    }
    ctx.strokeStyle = '#ff5577';
    for (const b of this.world.of('bullet') as readonly Bullet[]) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** HUD : chrono en haut, jauge circulaire de chaque joueur dans les coins du bas. Rien d'autre. */
  private drawHud(r: Renderer): void {
    const t = Math.max(0, Math.ceil(this.roundTime));
    drawChrono(r, t, this.phase === 'fight' && t <= 10, this.time);
    this.players.forEach((p, i) => {
      drawGauge(
        r,
        i,
        LOOKS[i]!,
        this.s.sheets[i]!,
        {
          hp: Math.max(0, p.hp),
          maxHp: CFG.player.hp,
          trail: this.trail[i]!,
          ammo: p.ammo,
          maxAmmo: CFG.weapon.maxAmmo,
          reload: p.ammo < CFG.weapon.maxAmmo ? p.reload / CFG.weapon.reloadTime : 0,
          superFrac: Math.min(1, p.charge / CFG.super.max),
          wins: this.wins[i] ?? 0,
        },
        this.time,
      );
    });
  }

  /** Bruits de pas : une boucle par joueur tant qu'il bouge, plus rapide en course. */
  private updateSteps(): void {
    this.players.forEach((p, i) => {
      const speed = Math.hypot(p.vx, p.vy);
      const moving = p.alive && this.phase !== 'matchEnd' && speed > 60;
      const rate = 0.85 + 0.45 * Math.min(1, speed / CFG.player.maxSpeed);
      this.s.audio.loop(`steps${i}`, 'steps', moving, rate);
    });
  }

  /** Traînée de dégâts des jauges : reste 0,12 s puis rejoint la vie réelle. */
  private updateTrail(dt: number): void {
    this.players.forEach((p, i) => {
      const hp = Math.max(0, p.hp);
      if (hp < this.lastHp[i]!) this.trailHold[i] = 0.12;
      this.lastHp[i] = hp;
      if (hp >= this.trail[i]!) this.trail[i] = hp;
      else if (this.trailHold[i]! > 0) this.trailHold[i]! -= dt;
      else this.trail[i] = Math.max(hp, this.trail[i]! - (this.trail[i]! - hp) * Math.min(1, dt * 7) - dt * 20);
    });
  }

  private drawOverlay(r: Renderer): void {
    // Les annonces sont pensées pour un petit écran : on les agrandit autour du centre.
    if (!this.pause && this.resumeT <= 0) {
      r.ctx.save();
      r.ctx.translate(r.width / 2, r.height / 2);
      r.ctx.scale(UI, UI);
      this.drawAnnouncements(r);
      r.ctx.restore();
    }
    if (this.phase === 'matchEnd' && this.phaseT > 1 && !this.pause) {
      this.endList.draw(r, THEME, this.time);
      drawHints(r, '← →  choisir     ·     Entrée / clic  valider', THEME);
    }
    if (this.pause) this.drawPause(r);
    else if (this.resumeT > 0) this.drawResume(r);
  }

  /** Fige l'image de la partie : flou et assombrissement, par-dessus ce qui vient d'être dessiné. */
  private frost(r: Renderer, dark: number): void {
    const { ctx } = r;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = `blur(7px) brightness(${dark})`;
    ctx.drawImage(ctx.canvas, 0, 0);
    ctx.restore();
  }

  private drawPause(r: Renderer): void {
    const pz = this.pause!;
    this.frost(r, 0.5);
    const cx = r.width / 2;
    drawPanel(r, { x: cx - 380, y: 230, w: 760, h: 620 }, THEME, 28);
    r.text('PAUSE', cx, 330, { size: 84, align: 'center', weight: '900', color: THEME.text });
    r.text(`Manche ${Math.max(1, this.roundNo)}   ·   ${this.wins[0]} — ${this.wins[1]}`, cx, 392, { size: 28, align: 'center', weight: '700', color: THEME.dim });
    pz.list.draw(r, THEME, this.time);
    drawHints(r, '↑ ↓  choisir     ·     Entrée / clic  valider     ·     Échap  continuer', THEME);
    pz.confirm.draw(r, THEME, this.time);
  }

  private drawResume(r: Renderer): void {
    const n = Math.max(1, Math.ceil(this.resumeT));
    const frac = this.resumeT - Math.floor(this.resumeT);
    r.ctx.fillStyle = 'rgba(6,8,13,0.45)';
    r.ctx.fillRect(0, 0, r.width, r.height);
    r.text('REPRISE', r.width / 2, r.height / 2 - 150, { size: 40, align: 'center', weight: '800', color: THEME.dim });
    r.ctx.save();
    r.ctx.translate(r.width / 2, r.height / 2);
    const k = 1 + frac * 0.35;
    r.ctx.scale(k, k);
    r.text(String(n), 0, 70, { size: 220, align: 'center', weight: '900', color: '#ffffff', alpha: 0.5 + 0.5 * frac });
    r.ctx.restore();
  }

  private drawAnnouncements(r: Renderer): void {
    const cx = 0;
    const cy = 0;
    const halfW = r.width / 2 / UI;

    if (this.phase === 'countdown') {
      const n = Math.ceil(this.phaseT - 0.6);
      const frac = (this.phaseT - 0.6) - Math.floor(this.phaseT - 0.6);
      if (n >= 1) {
        const k = 1 + Math.pow(frac, 6) * 0.5;
        r.ctx.save();
        r.ctx.translate(cx, cy);
        r.ctx.scale(k, k);
        r.text(String(n), 0, 40, { size: 130, align: 'center', color: '#fff', weight: '900', alpha: 0.4 + 0.6 * (1 - frac * 0.3) });
        r.ctx.restore();
      } else {
        r.text('GO !', cx, cy + 36, { size: 110, align: 'center', color: '#fff', weight: '900' });
      }
      return;
    }

    if (this.phase === 'fight' && this.goT > 0) {
      r.text('GO !', cx, cy + 36, { size: 90 + (0.6 - this.goT) * 40, align: 'center', color: '#fff', weight: '900', alpha: this.goT / 0.6 });
    }

    if (this.phase === 'roundEnd' || this.phase === 'matchEnd') {
      if (this.phase === 'matchEnd') {
        r.ctx.fillStyle = `rgba(6,8,13,${Math.min(0.55, this.phaseT * 0.8)})`;
        r.ctx.fillRect(-halfW, -r.height / 2 / UI, halfW * 2, r.height / UI);
      }
      r.ctx.fillStyle = 'rgba(8,10,16,0.6)';
      r.ctx.fillRect(-halfW, cy - 70, halfW * 2, 140);
      r.text(this.banner.text, cx, cy - 6, { size: 46, align: 'center', color: this.banner.color, weight: '900' });
      r.text(this.banner.sub, cx, cy + 36, { size: 28, align: 'center', color: '#fff' });
    }
  }
}
