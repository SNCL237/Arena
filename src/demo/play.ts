import { ButtonList, ConfirmBox, drawHints, drawPanel, type Renderer, type Scene, reflect } from '../engine';
import type { Shared } from './ctx';
import { CFG, COLORS, type PlayerLook } from './config';
import { CURRENT_ARENA } from './arena';
import { BotController, navFor } from './bot';
import { CommandoView } from './commando';
import { HumanController } from './controllers';
import { drawChrono, drawGauge, drawGaugeTag } from './hud';
import { type Bullet, type Controller, Match, type MatchEvents, type MatchPlayer, matchWinner } from './match';
import { type MatchSetup, type Slot, buildRoster, roleLabel } from './roster';
import { THEME, drawShape, readUi } from './ui';

type Phase = 'countdown' | 'fight' | 'roundEnd' | 'matchEnd';

/** Données reçues en entrant dans la partie : les réglages de l'écran de préparation. */
export interface PlayData {
  setup?: MatchSetup;
}

/** Échelle des textes d'annonce (pensés pour un écran de 540 px de haut). */
const UI = CFG.screen.h / 560;

/**
 * Scène de partie : affichage, sons, annonces, pause et fin de partie.
 * La simulation (joueurs, balles, règles) est dans `Match` ; humains et bots y sont commandés
 * de la même façon, par un `Controller`.
 */
export class PlayScene implements Scene {
  private match: Match | null = null;
  private setup: MatchSetup | null = null;
  private roster: Slot[] = [];
  private looks: PlayerLook[] = [];
  private phase: Phase = 'countdown';
  /** Menu de pause ouvert (la simulation est figée, bots compris). */
  private pause: { list: ButtonList; confirm: ConfirmBox; pending: 'restart' | 'menu' | null } | null = null;
  /** Compte à rebours de reprise après CONTINUER. */
  private resumeT = 0;
  private lastResumeN = 0;
  private endList = new ButtonList(
    [
      { id: 'rematch', label: 'REVANCHE' },
      { id: 'change', label: 'CHANGER' },
      { id: 'menu', label: 'MENU' },
    ],
    { cx: CFG.screen.w / 2, y: CFG.screen.h / 2 + 190, w: 340, h: 88, gap: 36, direction: 'row' },
  );
  private phaseT = 0;
  private roundNo = 0;
  private lastCount = -1;
  private goT = 0;
  private banner = { text: '', sub: '', color: '#fff' };
  private time = 0;
  /** Un sprite par joueur, gardé d'une manche à l'autre. */
  private views: CommandoView[] = [];
  /** Jauges : vie affichée avant le dernier coup, et délai avant qu'elle se résorbe. */
  private trail: number[] = [];
  private trailHold: number[] = [];
  private lastHp: number[] = [];
  private dust: number[] = [];

  constructor(private s: Shared) {}

  /**
   * Toute entrée dans la scène commence une nouvelle partie : avec les réglages reçus
   * (COMBAT), ou les mêmes qu'avant (RECOMMENCER).
   */
  enter(data?: unknown): void {
    const d = data as PlayData | undefined;
    if (d?.setup) this.setup = d.setup;
    this.setup ??= this.s.prefs.setup('multi');
    this.build(this.setup);
    this.newMatch();
  }

  /** En quittant la partie, les bruits de pas s'arrêtent. */
  exit(): void {
    this.s.audio.stopLoops();
  }

  private build(setup: MatchSetup): void {
    const { input, rng, map, sprites } = this.s;
    this.roster = buildRoster(setup);
    this.looks = this.roster.map((sl) => sl.look);
    const controllers: Controller[] = this.roster.map((sl) =>
      sl.kind === 'human' ? new HumanController(input, sl.keys) : new BotController(sl.level!, rng.fork(), sl.idx),
    );
    this.views = this.roster.map((sl) => {
      const sheet = sprites.get(sl.look.sprite);
      if (!sheet) throw new Error(`Planche du Commando ${sl.look.sprite} non chargée`);
      return new CommandoView(sheet);
    });
    this.match = new Match(map, controllers, this.events());
    // La grille de navigation des bots est calculée ici, une fois, et non à leur première décision.
    if (this.roster.some((sl) => sl.kind === 'bot')) navFor(map);
    const n = this.roster.length;
    this.trail = Array<number>(n).fill(CFG.player.hp);
    this.lastHp = Array<number>(n).fill(CFG.player.hp);
    this.trailHold = Array<number>(n).fill(0);
    this.dust = Array<number>(n).fill(0);
  }

  private get m(): Match {
    return this.match!;
  }

  private newMatch(): void {
    this.pause = null;
    this.resumeT = 0;
    this.m.wins.fill(0);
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
    if (ui.back || (this.s.input.rawPressed('KeyP') && !this.isBound('KeyP'))) {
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
    const { input } = this.s;
    for (let p = 0; p < input.playerCount; p++) if (Object.values(input.getBindings(p)).includes(code)) return true;
    return false;
  }

  // ───────────────────────── Manches ─────────────────────────

  private startCountdown(): void {
    this.roundNo++;
    this.s.fx.clear();
    this.m.setupRound();
    for (const p of this.m.players) {
      this.views[p.idx]!.reset(p.fx, p.fy);
      this.trail[p.idx] = CFG.player.hp;
      this.lastHp[p.idx] = CFG.player.hp;
      this.trailHold[p.idx] = 0;
    }
    this.phase = 'countdown';
    this.phaseT = CFG.match.countdown + 0.6;
    this.lastCount = -1;
  }

  private scoreLine(): string {
    return this.m.wins.join(' — ');
  }

  private endRound(winner: number): void {
    this.phase = 'roundEnd';
    this.phaseT = CFG.match.roundEndDelay;
    const { audio, game } = this.s;
    const wins = this.m.wins;
    if (winner >= 0) {
      wins[winner] = (wins[winner] ?? 0) + 1;
      const look = this.looks[winner]!;
      this.banner = { text: `Manche à ${look.name}`, sub: this.scoreLine(), color: look.color };
    } else {
      this.banner = { text: 'Égalité', sub: this.scoreLine(), color: COLORS.text };
    }
    for (const p of this.m.players) {
      if (p.idx === winner) this.views[p.idx]!.victory();
      else if (p.alive) this.views[p.idx]!.defeat();
    }
    audio.play('win');
    game.slowMo(0.3, 0.9);
    const champ = matchWinner(wins);
    if (champ >= 0) {
      const look = this.looks[champ]!;
      this.banner = { text: `${look.name} remporte la partie`, sub: this.scoreLine(), color: look.color };
      this.phase = 'matchEnd';
      this.phaseT = 0;
    }
  }

  // ───────────────────────── Mise à jour ─────────────────────────

  update(dt: number): void {
    const { input, audio, debug } = this.s;
    const m = this.m;
    this.time += dt;
    debug.extra['balles'] = m.bullets.length;
    debug.extra['particules'] = this.s.fx.particleCount;
    debug.extra['IA (bots)'] = `${m.aiMs.toFixed(3)} ms/pas · pointe ${m.aiPeak.toFixed(2)} ms`;
    m.players.forEach((p) => {
      const c = m.controllers[p.idx];
      const extra = c instanceof BotController ? ` · ${c.label}` : '';
      debug.extra[`anim J${p.idx + 1}`] = this.views[p.idx]!.label + extra;
    });

    // Pause : menu ouvert, ou compte à rebours de reprise. La simulation est figée (bots compris).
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
    const pauseKey = input.rawPressed('Escape') || (input.rawPressed('KeyP') && !this.isBound('KeyP'));
    if (this.phase !== 'matchEnd' && pauseKey) {
      this.openPause();
      return;
    }

    // Outil de test de charge : F6 lance 300 balles inoffensives.
    if (input.rawPressed('F6')) m.stress(() => this.s.rng.next());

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

      case 'fight': {
        this.goT = Math.max(0, this.goT - dt);
        this.simulate(dt, true);
        const o = m.outcome();
        if (o !== null) this.endRound(o);
        return;
      }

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
          } else if (res.activated === 'change') {
            audio.play('confirm');
            this.s.nav.go('setup', { mode: this.setup!.mode });
          } else if (res.activated === 'menu' || ui.back) {
            audio.play('back');
            this.s.nav.go('menu');
          }
        }
        return;
    }
  }

  /** Avance tout : partie (joueurs, balles), sprites, jauges, bruits de pas, effets. */
  private simulate(dt: number, live: boolean): void {
    const m = this.m;
    m.step(dt, live);
    for (const p of m.players) this.views[p.idx]!.update(dt, p);
    this.updateDust(dt);
    this.updateTrails();
    this.updateGaugeTrail(dt);
    this.updateSteps();
    this.s.fx.update(dt);
  }

  /** Sons et effets des événements de la partie (la partie elle-même n'en sait rien). */
  private events(): MatchEvents {
    const { fx, audio, r, game } = this.s;
    const look = (p: MatchPlayer | Bullet): PlayerLook | null => {
      const i = p.category === 'player' ? p.idx : p.owner;
      return i >= 0 ? this.looks[i]! : null;
    };
    return {
      reloadFull: () => audio.play('reloadFull'),
      shoot: (p) => {
        const lk = look(p)!;
        this.views[p.idx]!.shoot();
        audio.play('shoot');
        r.shake(0.07);
        fx.burst(p.x + p.fx * 20, p.y + p.fy * 20, {
          count: 6,
          color: [lk.glow, '#fff'],
          angle: Math.atan2(p.fy, p.fx),
          spread: 0.8,
          speed: 220,
          life: 0.18,
          size: 2.2,
          shape: 'streak',
        });
      },
      empty: (p) => {
        this.views[p.idx]!.empty();
        audio.play('empty');
        fx.text(p.x, p.y - 26, 'Vide', COLORS.dim, 13, 0.5);
      },
      superAttack: (p) => {
        const lk = look(p)!;
        this.views[p.idx]!.superAttack();
        audio.play('super');
        r.shake(0.35);
        r.punch(1.03);
        fx.ring(p.x, p.y, 14, 70, lk.glow, 0.35, 4);
        fx.burst(p.x, p.y, { count: 22, color: [lk.color, lk.glow, '#fff'], speed: 260, life: 0.4, size: 2.6 });
        fx.text(p.x, p.y - 30, 'SUPER !', lk.glow, 20, 0.9);
      },
      superReady: (p) => {
        audio.play('superReady');
        fx.text(p.x, p.y - 34, 'SUPER prêt', look(p)!.glow, 14, 0.9);
      },
      hit: (p, b, shooter, nx, ny) => {
        const lk = look(p)!;
        const own = shooter === p;
        fx.text(p.x, p.y - 22, own ? `-${b.damage} aïe !` : `-${b.damage}`, own ? COLORS.danger : '#fff', 18, 0.75);
        fx.burst(p.x, p.y, { count: 14, color: [lk.color, lk.glow, '#fff'], angle: Math.atan2(ny, nx), spread: 2.2, speed: 240, life: 0.35, size: 2.8 });
        fx.ring(p.x, p.y, 8, 30, '#fff', 0.18, 2.5);
        audio.play('hit');
        r.shake(0.28);
        game.hitStop(0.045);
        if (p.hp > 0) this.views[p.idx]!.hit();
      },
      burn: (p, damage) => {
        fx.text(p.x, p.y - 30, `-${damage}`, COLORS.danger, 18, 0.7);
        fx.burst(p.x, p.y + 8, { count: 12, color: ['#ff3b4a', '#ff9a3c', '#ffd36a'], speed: 120, life: 0.45, size: 2.6, gravity: -120 });
        audio.play('burn');
        r.shake(0.12);
        if (p.hp > 0) this.views[p.idx]!.hit();
      },
      kill: (p, nx, ny) => {
        const lk = look(p)!;
        this.views[p.idx]!.die();
        fx.burst(p.x, p.y, { count: 60, color: [lk.color, lk.glow, lk.dark, '#fff'], speed: 380, life: 0.8, size: 4, drag: 2.2 });
        fx.burst(p.x, p.y, { count: 14, color: '#fff', angle: Math.atan2(ny, nx), spread: 1, speed: 420, life: 0.4, size: 2, shape: 'streak' });
        fx.ring(p.x, p.y, 10, 120, lk.glow, 0.5, 5);
        fx.ring(p.x, p.y, 4, 70, '#fff', 0.3, 3);
        audio.play('boom');
        r.shake(0.95);
        r.punch(1.07);
        r.flash(lk.glow, 0.7);
        game.hitStop(0.14);
      },
      wall: (b, ang, bounced) => {
        const col = look(b)?.glow ?? '#ddd';
        if (bounced) {
          fx.burst(b.x, b.y, { count: 5, color: [col, '#fff'], angle: ang, spread: 1.6, speed: 150, life: 0.2, size: 2, shape: 'streak' });
          if (!b.harmless) audio.play('bounce');
        } else {
          fx.burst(b.x, b.y, { count: 8, color: [col, '#fff', '#9aa3c4'], angle: ang, spread: 2, speed: 180, life: 0.28, size: 2.4 });
          if (!b.harmless) {
            audio.play('wall');
            r.shake(0.03);
          }
        }
      },
      cancel: (a, b, x, y) => {
        fx.burst(x, y, { count: 14, color: [look(a)!.glow, look(b)!.glow, '#fff'], speed: 220, life: 0.3, size: 2.4 });
        fx.ring(x, y, 4, 22, '#fff', 0.2, 2);
        audio.play('cancel');
      },
    };
  }

  /** Poussière de course. */
  private updateDust(dt: number): void {
    for (const p of this.m.players) {
      if (!p.alive) continue;
      const speed = Math.hypot(p.vx, p.vy);
      this.dust[p.idx]! -= dt;
      if (speed > 120 && this.dust[p.idx]! <= 0) {
        this.dust[p.idx] = 0.05;
        this.s.fx.burst(p.x - p.vx * 0.03, p.y + 8 - p.vy * 0.03, {
          count: 1,
          color: ['#5a6380', '#6b7599'],
          speed: 18,
          life: 0.3,
          size: 2.4,
          shape: 'circle',
          drag: 4,
        });
      }
    }
  }

  /** Traînée courte de la couleur du tireur, pour savoir d'où vient un tir. */
  private updateTrails(): void {
    for (const b of this.m.bullets) {
      if (b.alive && b.owner >= 0 && Math.random() < 0.9) {
        this.s.fx.burst(b.x, b.y, { count: 1, color: this.looks[b.owner]!.glow, speed: 6, life: 0.16, size: b.r * 0.8, shape: 'circle', drag: 6 });
      }
    }
  }

  // ───────────────────────── Affichage ─────────────────────────

  render(r: Renderer, alpha: number): void {
    void alpha;
    const { fx, map, debug, game } = this.s;
    const m = this.m;
    r.ctx.fillStyle = COLORS.bg;
    r.ctx.fillRect(0, 0, r.width, r.height);

    r.world((ctx) => {
      ctx.save();
      // L'arène occupe tout l'écran (monde de 2000 × 1120 px affiché sur 2020 × 1120).
      ctx.scale(r.width / map.width, r.height / map.height);
      this.drawArena(ctx);
      for (const p of m.players) if (p.alive) this.drawAim(ctx, p);
      for (const b of m.bullets) this.drawBullet(ctx, b);
      for (const p of m.players) if (!p.alive) this.views[p.idx]!.draw(ctx, p.x, p.y - 4, CFG.player.spriteScale);
      for (const p of [...m.players].filter((q) => q.alive).sort((a, b) => a.y - b.y)) this.drawPlayer(ctx, p);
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
  private drawAim(ctx: CanvasRenderingContext2D, p: MatchPlayer): void {
    const { map } = this.s;
    const look = this.looks[p.idx]!;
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
    const look = b.owner >= 0 ? this.looks[b.owner]! : null;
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

  private drawPlayer(ctx: CanvasRenderingContext2D, p: MatchPlayer): void {
    const look = this.looks[p.idx]!;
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
    this.views[p.idx]!.draw(ctx, p.x, p.y - 4, CFG.player.spriteScale);
    ctx.restore();

    // Repère de forme (rond, triangle, carré, losange) : on reconnaît chaque joueur sans se fier à la couleur.
    const my = p.y - half - 37;
    drawShape(ctx, look.head, p.x - 21, my + 2, 3.5, look.glow, 'rgba(0,0,0,0.6)');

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
    for (const p of this.m.players) {
      if (!p.alive) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, CFG.player.hitRadius, 0, Math.PI * 2);
      ctx.stroke();
      const h = CFG.player.size / 2;
      ctx.strokeRect(p.x - h, p.y - h, h * 2, h * 2);
    }
    ctx.strokeStyle = '#ff5577';
    for (const b of this.m.bullets) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** HUD : chrono en haut, jauge circulaire de chaque joueur dans un coin de l'écran, avec HUMAIN ou BOT. */
  private drawHud(r: Renderer): void {
    const m = this.m;
    const t = Math.max(0, Math.ceil(m.roundTime));
    drawChrono(r, t, this.phase === 'fight' && t <= 10, this.time);
    for (const p of m.players) {
      const i = p.idx;
      const look = this.looks[i]!;
      drawGauge(
        r,
        i,
        look,
        this.s.sprites.get(look.sprite)!,
        {
          hp: Math.max(0, p.hp),
          maxHp: CFG.player.hp,
          trail: this.trail[i]!,
          ammo: p.ammo,
          maxAmmo: CFG.weapon.maxAmmo,
          reload: p.ammo < CFG.weapon.maxAmmo ? p.reload / CFG.weapon.reloadTime : 0,
          superFrac: Math.min(1, p.charge / CFG.super.max),
          wins: m.wins[i] ?? 0,
        },
        this.time,
      );
      drawGaugeTag(r, i, look, look.name.toUpperCase(), roleLabel(this.roster[i]!), p.alive);
    }
  }

  /** Bruits de pas : une boucle par joueur tant qu'il bouge, plus rapide en course. */
  private updateSteps(): void {
    for (const p of this.m.players) {
      const speed = Math.hypot(p.vx, p.vy);
      const moving = p.alive && this.phase !== 'matchEnd' && speed > 60;
      const rate = 0.85 + 0.45 * Math.min(1, speed / CFG.player.maxSpeed);
      this.s.audio.loop(`steps${p.idx}`, 'steps', moving, rate);
    }
  }

  /** Traînée de dégâts des jauges : reste 0,12 s puis rejoint la vie réelle. */
  private updateGaugeTrail(dt: number): void {
    for (const p of this.m.players) {
      const i = p.idx;
      const hp = Math.max(0, p.hp);
      if (hp < this.lastHp[i]!) this.trailHold[i] = 0.12;
      this.lastHp[i] = hp;
      if (hp >= this.trail[i]!) this.trail[i] = hp;
      else if (this.trailHold[i]! > 0) this.trailHold[i]! -= dt;
      else this.trail[i] = Math.max(hp, this.trail[i]! - (this.trail[i]! - hp) * Math.min(1, dt * 7) - dt * 20);
    }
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
    r.text(`Manche ${Math.max(1, this.roundNo)}   ·   ${this.scoreLine()}`, cx, 392, { size: 28, align: 'center', weight: '700', color: THEME.dim });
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
      const frac = this.phaseT - 0.6 - Math.floor(this.phaseT - 0.6);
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
      this.drawScores(r, cy + 36);
    }
  }

  /** Score de chaque joueur, chacun dans sa couleur (« 2 — 1 — 0 »). */
  private drawScores(r: Renderer, y: number): void {
    const { ctx } = r;
    const wins = this.m.wins;
    // À deux joueurs, l'annonce reste exactement celle du duel.
    if (wins.length === 2) {
      r.text(this.scoreLine(), 0, y, { size: 28, align: 'center', color: '#fff' });
      return;
    }
    ctx.save();
    ctx.font = '700 28px system-ui, "Segoe UI", sans-serif';
    const sep = '  —  ';
    const parts = wins.map(String);
    const widths = parts.map((p) => ctx.measureText(p).width);
    const sepW = ctx.measureText(sep).width;
    let x = -(widths.reduce((a, b) => a + b, 0) + sepW * (parts.length - 1)) / 2;
    ctx.restore();
    parts.forEach((p, i) => {
      if (i > 0) {
        r.text(sep, x, y, { size: 28, color: '#fff' });
        x += sepW;
      }
      r.text(p, x, y, { size: 28, color: this.looks[i]!.glow });
      x += widths[i]!;
    });
  }
}
