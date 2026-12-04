import { type Dir8, SpriteAnimator, type SpriteSheet, dir8 } from '../engine';

/** Ce que le jeu dit au personnage à chaque pas : son état, en vocabulaire de jeu. */
export interface BodyState {
  /** Vitesse actuelle (px/s). */
  vx: number;
  vy: number;
  /** Direction de visée (unitaire). */
  fx: number;
  fy: number;
  aiming: boolean;
  alive: boolean;
}

type OneShot = 'shoot' | 'super_attack' | 'hit' | 'out_of_ammo' | 'respawn_down';
type Pose = 'none' | 'victory' | 'defeat';

const WALK_MIN = 25;
const RUN_MIN = 150;

/**
 * Choisit l'animation du Commando selon l'état du joueur, et la dessine.
 * Les actions courtes (tir, super, touché…) passent devant le déplacement ; un tir en
 * mouvement combine les jambes (direction de déplacement) et le buste (direction de tir).
 */
export class CommandoView {
  private full: SpriteAnimator;
  private legs: SpriteAnimator;
  private torso: SpriteAnimator;
  private oneShot: OneShot | null = null;
  private pose: Pose = 'none';
  private layered = false;
  private facing: Dir8 = 'down';
  private dead = false;

  constructor(sheet: SpriteSheet) {
    this.full = new SpriteAnimator(sheet);
    this.legs = new SpriteAnimator(sheet);
    this.torso = new SpriteAnimator(sheet);
  }

  /** Nouvelle manche : réapparition, puis attente. */
  reset(fx: number, fy: number): void {
    this.dead = false;
    this.pose = 'none';
    this.facing = dir8(fx, fy);
    this.trigger('respawn_down');
  }

  shoot(): void {
    this.trigger('shoot');
  }
  superAttack(): void {
    this.trigger('super_attack');
  }
  hit(): void {
    if (this.oneShot !== 'super_attack') this.trigger('hit');
  }
  empty(): void {
    this.trigger('out_of_ammo');
  }
  die(): void {
    this.dead = true;
    this.oneShot = null;
    this.layered = false;
    this.full.play(`death_${this.facing}`, true);
  }
  victory(): void {
    if (!this.dead) this.pose = 'victory';
  }
  defeat(): void {
    if (!this.dead) this.pose = 'defeat';
  }

  private trigger(a: OneShot): void {
    this.oneShot = a;
    this.full.play(a === 'respawn_down' ? a : `${a}_${this.facing}`, true);
    if (a === 'shoot') this.torso.play(`torso_shoot_${this.facing}`, true);
  }

  update(dt: number, s: BodyState): void {
    if (this.dead) {
      this.full.update(dt);
      return;
    }
    const speed = Math.hypot(s.vx, s.vy);
    const moveDir = dir8(s.vx, s.vy, this.facing);
    this.facing = dir8(s.fx, s.fy, this.facing);
    const gait = speed > RUN_MIN ? 'run' : speed > WALK_MIN ? 'walk' : 'idle';

    if (this.pose !== 'none') {
      this.layered = false;
      this.full.play(this.pose === 'victory' ? 'victory_down' : 'defeat_down');
      this.full.update(dt);
      return;
    }

    if (this.oneShot) {
      // Tir pendant un déplacement : jambes + buste.
      if (this.oneShot === 'shoot' && gait !== 'idle') {
        this.layered = true;
        this.legs.play(`legs_${gait}_${moveDir}`);
        this.torso.play(`torso_shoot_${this.facing}`);
        this.legs.update(dt);
        this.torso.update(dt);
        this.full.update(dt);
        if (this.torso.finished) this.endOneShot();
        return;
      }
      // Un tir à vide ou une réapparition s'interrompt si le joueur repart.
      if ((this.oneShot === 'out_of_ammo' || this.oneShot === 'respawn_down') && gait !== 'idle' && this.full.frame > 2) {
        this.endOneShot();
      } else {
        this.layered = false;
        if (this.oneShot !== 'respawn_down') this.full.play(`${this.oneShot}_${this.facing}`);
        this.full.update(dt);
        if (this.full.finished) this.endOneShot();
        else return;
      }
    }

    this.layered = false;
    if (s.aiming) this.full.play(`aim_${this.facing}`);
    else if (gait === 'idle') this.full.play(`idle_${this.facing}`);
    else this.full.play(`${gait}_${moveDir}`);
    this.full.update(dt);
  }

  private endOneShot(): void {
    this.oneShot = null;
    this.layered = false;
  }

  draw(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
    if (this.layered) {
      this.legs.draw(ctx, x, y, scale);
      this.torso.draw(ctx, x, y, scale, this.legs.upperOffsetY);
    } else {
      this.full.draw(ctx, x, y, scale);
    }
  }

  /** Nom de l'animation affichée (débogage). */
  get label(): string {
    return this.layered ? `${this.legs.key} + ${this.torso.key}` : (this.full.key ?? '');
  }
}
