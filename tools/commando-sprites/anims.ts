import { type Pose, type V3, ease, lerp, lerp3, norm, stance } from './model.js';

const DEG = Math.PI / 180;

export interface Dir {
  name: string;
  a: number;
}
/** Huit directions, dans l'ordre du cadran (sens horaire à l'écran, en partant du bas). */
export const D8: Dir[] = [
  { name: 'down', a: 0 },
  { name: 'down_left', a: 315 * DEG },
  { name: 'left', a: 270 * DEG },
  { name: 'up_left', a: 225 * DEG },
  { name: 'up', a: 180 * DEG },
  { name: 'up_right', a: 135 * DEG },
  { name: 'right', a: 90 * DEG },
  { name: 'down_right', a: 45 * DEG },
];
const DOWN: Dir[] = [{ name: 'down', a: 0 }];

export interface AnimDef {
  name: string;
  dirs: Dir[] | null;
  frames: number;
  fps: number;
  loop: boolean;
  /** Pour une animation qui se joue une fois puis boucle sur sa fin (charge, victoire). */
  loopFrom?: number;
  layer: 'full' | 'lower' | 'upper';
  description: string;
  pose: (a: number, i: number, n: number) => Pose;
}

// ───────────────────────────── Briques de pose ─────────────────────────────

const pick = (arr: number[], i: number): number => arr[Math.min(i, arr.length - 1)]!;

function breathe(p: Pose, t: number): Pose {
  const s = Math.sin(t * Math.PI * 2);
  p.bob = 0.45 * s;
  p.handL = [p.handL[0], p.handL[1], p.handL[2] + 0.5 * Math.sin(t * Math.PI * 2 + 0.6)];
  p.handR = [p.handR[0], p.handR[1], p.handR[2] + 0.4 * Math.sin(t * Math.PI * 2 + 0.6)];
  p.headPitch = 0.025 * s;
  return p;
}

/** Posture de visée à deux mains ; `r` = recul (0 à 1,3). */
function aim(p: Pose, r = 0): Pose {
  p.handR = [3, 17 - 3.6 * r, 39 + 1.3 * r];
  p.handL = [-1, 14.5 - 3 * r, 37.5 + 1.1 * r];
  p.gunDir = norm([0, 1, 0.42 * r]);
  p.lean = 0.04 - 0.08 * r;
  return p;
}

/** Cycle de marche ou de course ; `t` dans [0, 1). Si `arms`, les bras balancent. */
function gait(p: Pose, t: number, run: boolean, arms: boolean): Pose {
  const ph = t * Math.PI * 2;
  const s = Math.sin(ph);
  const c = Math.cos(ph);
  const stride = run ? 9.5 : 5.5;
  const lift = run ? 5.5 : 2.6;
  const fx = run ? 4.8 : 5.6;
  p.footL = [-fx, stride * s, Math.max(0, c) * lift];
  p.footR = [fx, -stride * s, Math.max(0, -c) * lift];
  p.bob = run ? 1.5 * Math.cos(2 * ph) - 0.9 : 0.7 * Math.cos(2 * ph) - 0.2;
  p.lean = run ? 0.2 : 0.05;
  if (arms) {
    if (run) {
      p.handL = [-14.5, 5 - 7 * s, 32];
      p.handR = [13.5, 9 + 5 * s, 33];
      p.gunDir = norm([0, 1, -0.25]);
      p.twist = 0.12 * s;
    } else {
      p.handL = [-16, 1 - 5 * s, 26.5];
      p.handR = [15.5, 6.5 + 3.5 * s, 28];
    }
  }
  return p;
}

interface Key {
  t: number;
  hl?: V3;
  hr?: V3;
  gd?: V3;
  lean?: number;
  hp?: number;
  hy?: number;
  bob?: number;
}

/** Interpole des images clés (positions des mains, arme, tête) avec adoucissement. */
function track(p: Pose, keys: Key[], t: number): Pose {
  const fields: (keyof Key)[] = ['hl', 'hr', 'gd', 'lean', 'hp', 'hy', 'bob'];
  for (const f of fields) {
    const ks = keys.filter((k) => k[f] !== undefined);
    if (ks.length === 0) continue;
    let a = ks[0]!;
    let b = ks[ks.length - 1]!;
    for (let i = 0; i < ks.length - 1; i++) {
      if (t >= ks[i]!.t && t <= ks[i + 1]!.t) {
        a = ks[i]!;
        b = ks[i + 1]!;
        break;
      }
    }
    const u = t <= a.t ? 0 : t >= b.t ? 1 : ease((t - a.t) / (b.t - a.t || 1));
    const va = a[f]!;
    const vb = b[f]!;
    const v = typeof va === 'number' ? lerp(va, vb as number, u) : lerp3(va as V3, vb as V3, u);
    switch (f) {
      case 'hl': p.handL = v as V3; break;
      case 'hr': p.handR = v as V3; break;
      case 'gd': p.gunDir = norm(v as V3); break;
      case 'lean': p.lean = v as number; break;
      case 'hp': p.headPitch = v as number; break;
      case 'hy': p.headYaw = v as number; break;
      case 'bob': p.bob = v as number; break;
    }
  }
  return p;
}

const tLoop = (i: number, n: number): number => i / n;
const tOnce = (i: number, n: number): number => (n <= 1 ? 1 : i / (n - 1));

// Positions de repos (pour revenir à la posture normale)
const REST = stance(0);
const AIM = aim(stance(0));

// ───────────────────────────── Catalogue ─────────────────────────────

const RELOAD_KEYS: Key[] = [
  { t: 0, hr: AIM.handR, hl: AIM.handL, gd: [0, 1, 0], hp: 0 },
  { t: 0.12, hr: [6, 12, 36], hl: [-4, 12, 34], gd: [-0.3, 0.75, 0.55], hp: 0.25 },
  { t: 0.3, hl: [-11, 4, 26] },
  { t: 0.42, hl: [-11.5, 1, 23.5] },
  { t: 0.55, hl: [-7, 6, 30] },
  { t: 0.68, hl: [-1, 10, 32.5], hr: [6, 12, 36] },
  { t: 0.78, hl: [1, 11.5, 34.5] },
  { t: 0.88, hl: [-1, 15, 38.5], hr: [6, 10.8, 36.4], hp: 0.2 },
  { t: 1, hl: [-3, 13, 35.5], hr: [6, 12, 36], gd: [-0.3, 0.75, 0.55], hp: 0.1 },
];

function reloadPose(a: number, t: number): Pose {
  const p = track(stance(a), RELOAD_KEYS, t);
  p.expr = 'focus';
  if (t < 0.13) p.magInGun = true;
  else if (t < 0.46) {
    p.magInGun = false;
    const u = (t - 0.13) / 0.33;
    p.mag = lerp3([6, 12, 31], [12, 15, -1], u * u);
  } else if (t < 0.5) p.magInGun = false;
  else if (t < 0.78) {
    p.magInGun = false;
    p.mag = [p.handL[0], p.handL[1] + 0.5, p.handL[2] + 1.8];
  } else p.magInGun = true;
  return p;
}

export const ANIMS: AnimDef[] = [
  {
    name: 'idle', dirs: D8, frames: 8, fps: 8, loop: true, layer: 'full',
    description: 'Attente avec respiration',
    pose: (a, i, n) => breathe(stance(a), tLoop(i, n)),
  },
  {
    name: 'walk', dirs: D8, frames: 8, fps: 10, loop: true, layer: 'full',
    description: 'Marche',
    pose: (a, i, n) => gait(stance(a), tLoop(i, n), false, true),
  },
  {
    name: 'run', dirs: D8, frames: 8, fps: 14, loop: true, layer: 'full',
    description: 'Course',
    pose: (a, i, n) => gait(stance(a), tLoop(i, n), true, true),
  },
  {
    name: 'turn', dirs: null, frames: 16, fps: 20, loop: true, layer: 'full',
    description: "Tour complet par pas de 22,5° (bas → bas-gauche → gauche → …). Jouer les images entre l'orientation de départ et celle d'arrivée.",
    pose: (_a, i, n) => {
      const p = stance(-(i / n) * Math.PI * 2);
      return p;
    },
  },
  {
    name: 'aim', dirs: D8, frames: 6, fps: 8, loop: true, layer: 'full',
    description: 'Visée, pistolet tendu vers la cible',
    pose: (a, i, n) => {
      const t = tLoop(i, n);
      const p = aim(stance(a));
      p.bob = 0.35 * Math.sin(t * Math.PI * 2);
      return p;
    },
  },
  {
    name: 'shoot', dirs: D8, frames: 6, fps: 20, loop: false, layer: 'full',
    description: 'Tir : éclair de bouche, recul, retour en visée',
    pose: (a, i) => {
      const p = aim(stance(a), pick([0.7, 1, 0.7, 0.4, 0.15, 0], i));
      p.flash = pick([1.1, 0.55, 0, 0, 0, 0], i);
      return p;
    },
  },
  {
    name: 'weapon_recoil', dirs: D8, frames: 4, fps: 20, loop: false, layer: 'full',
    description: "Recul de l'arme seul (sans éclair)",
    pose: (a, i) => aim(stance(a), pick([1, 0.6, 0.25, 0], i)),
  },
  {
    name: 'reload', dirs: D8, frames: 12, fps: 14, loop: false, layer: 'full',
    description: 'Rechargement : éjection du chargeur, nouveau chargeur, armement',
    pose: (a, i, n) => reloadPose(a, tOnce(i, n)),
  },
  {
    name: 'reload_complete', dirs: D8, frames: 5, fps: 14, loop: false, layer: 'full',
    description: 'Fin du rechargement, retour en posture de combat',
    pose: (a, i, n) => {
      const t = tOnce(i, n);
      const from = reloadPose(a, 1);
      return track(stance(a), [
        { t: 0, hl: from.handL, hr: from.handR, gd: from.gunDir, hp: from.headPitch },
        { t: 1, hl: REST.handL, hr: REST.handR, gd: REST.gunDir, hp: 0 },
      ], t);
    },
  },
  {
    name: 'out_of_ammo', dirs: D8, frames: 8, fps: 10, loop: false, layer: 'full',
    description: 'Clic à vide, regard sur le pistolet, hochement de tête',
    pose: (a, i, n) => {
      const t = tOnce(i, n);
      const p = track(stance(a), [
        { t: 0, hr: AIM.handR, hl: AIM.handL, gd: [0, 1, 0], hy: 0, hp: 0 },
        { t: 0.14, hr: [3, 16.2, 39.3], gd: [0, 1, 0.06] },
        { t: 0.3, hr: [9, 12, 37], hl: [-3, 9, 32], gd: [0.55, 0.45, 0.6], hy: -0.35, hp: 0.35 },
        { t: 0.55, hy: -0.35 },
        { t: 0.68, hy: 0.22 },
        { t: 0.8, hy: -0.18 },
        { t: 1, hr: REST.handR, hl: REST.handL, gd: REST.gunDir, hy: 0, hp: 0 },
      ], t);
      p.expr = t > 0.2 && t < 0.62 ? 'surprised' : 'angry';
      p.smoke = pick([0, 0, 0.8, 0.55, 0.3, 0, 0, 0], i);
      return p;
    },
  },
  {
    name: 'hit', dirs: D8, frames: 4, fps: 16, loop: false, layer: 'full',
    description: 'Touché par un projectile',
    pose: (a, i) => {
      const p = stance(a);
      p.lean = pick([-0.26, -0.18, -0.08, 0], i);
      p.headPitch = pick([-0.2, -0.12, -0.04, 0], i);
      p.white = pick([0.9, 0.45, 0.1, 0], i);
      p.shift = [0, pick([-2, -2.5, -1.5, 0], i)];
      p.handL = [-17.5, -1, 30];
      p.handR = [16.5, 4, 31];
      p.expr = i < 3 ? 'hurt' : 'angry';
      return p;
    },
  },
  {
    name: 'damage_recovery', dirs: D8, frames: 6, fps: 12, loop: false, layer: 'full',
    description: 'Retour progressif à la posture normale après des dégâts',
    pose: (a, i, n) => {
      const t = tOnce(i, n);
      const p = track(stance(a), [
        { t: 0, lean: -0.18, hp: -0.12, hl: [-17.5, -1, 30], hr: [16.5, 4, 31] },
        { t: 0.45, lean: 0.06, hp: 0.08 },
        { t: 1, lean: 0, hp: 0, hl: REST.handL, hr: REST.handR },
      ], t);
      p.bodyRoll = 0.05 * Math.sin(t * Math.PI * 3) * (1 - t);
      p.expr = t < 0.5 ? 'hurt' : 'angry';
      return p;
    },
  },
  {
    name: 'knockback', dirs: D8, frames: 8, fps: 16, loop: false, layer: 'full',
    description: 'Repoussé en arrière, déséquilibre puis rétablissement',
    pose: (a, i) => {
      const p = stance(a);
      p.lean = pick([-0.1, -0.29, -0.31, -0.27, -0.2, -0.11, -0.05, 0], i);
      p.shift = [0, pick([-1, -2.5, -3.5, -4, -3.5, -2.5, -1.2, 0], i)];
      p.bodyRoll = pick([0, 0.13, -0.08, 0.06, -0.04, 0.02, 0, 0], i);
      p.white = pick([0.85, 0.4, 0, 0, 0, 0, 0, 0], i);
      const flail = pick([0.3, 1, 1, 0.7, 0.4, 0.2, 0.05, 0], i);
      p.handL = lerp3(REST.handL, [-20, 3, 41], flail);
      p.handR = lerp3(REST.handR, [19, 5, 40], flail);
      p.gunDir = norm(lerp3(REST.gunDir, [0.3, 0.5, 0.8], flail));
      p.footR = [6, pick([0, 5, 6, 3, 1, 0, 0, 0], i), pick([0, 3.5, 3, 1, 0, 0, 0, 0], i)];
      p.headPitch = -0.2 * flail;
      p.expr = i < 5 ? 'hurt' : 'angry';
      return p;
    },
  },
  {
    name: 'respawn', dirs: DOWN, frames: 12, fps: 16, loop: false, layer: 'full',
    description: "Réapparition : arrivée lumineuse, atterrissage, l'éclat s'estompe",
    pose: (a, i) => {
      const p = stance(a);
      p.squash = pick([0.25, 0.7, 1.15, 0.86, 1.06, 0.98, 1, 1, 1, 1, 1, 1], i);
      p.bob = pick([0, 0, 0, -2, 0.3, 0, 0, 0, 0, 0, 0, 0], i);
      p.white = pick([1, 1, 0.9, 0.7, 0.45, 0.25, 0.1, 0, 0, 0, 0, 0], i);
      p.alpha = pick([0.45, 0.75, 1], i);
      p.glow = pick([1, 1, 1, 0.9, 0.8, 0.7, 0.55, 0.4, 0.3, 0.2, 0.1, 0], i);
      p.expr = 'focus';
      return p;
    },
  },
  {
    name: 'spawn_effect', dirs: DOWN, frames: 12, fps: 14, loop: false, layer: 'full',
    description: 'Apparition progressive (matérialisation)',
    pose: (a, i, n) => {
      const t = tOnce(i, n);
      const p = breathe(stance(a), t);
      p.alpha = 0.12 + 0.88 * ease(Math.min(1, t * 1.6));
      p.white = Math.max(0, 1 - t * 1.3);
      p.glow = Math.max(0, 1 - t);
      return p;
    },
  },
  {
    name: 'invulnerability', dirs: D8, frames: 8, fps: 12, loop: true, layer: 'full',
    description: 'Protection temporaire : aura pulsante et léger clignotement',
    pose: (a, i, n) => {
      const t = tLoop(i, n);
      const p = breathe(stance(a), t);
      p.glow = 0.55 + 0.45 * Math.sin(t * Math.PI * 2);
      p.white = i % 4 === 0 ? 0.3 : 0;
      p.alpha = i % 2 === 0 ? 1 : 0.72;
      return p;
    },
  },
  {
    name: 'super_charge', dirs: D8, frames: 10, fps: 12, loop: false, loopFrom: 6, layer: 'full',
    description: "Préparation du super : posture basse, l'énergie monte (boucler sur les images 6 à 9 si la charge dure)",
    pose: (a, i, n) => {
      const t = tOnce(i, n);
      const e = ease(Math.min(1, t * 1.5));
      const p = stance(a);
      p.footL = [-9, 1, 0];
      p.footR = [9, -1, 0];
      p.bob = -3 * e + 0.4 * Math.sin(i * 1.7);
      p.lean = 0.12 * e;
      p.handR = lerp3(REST.handR, [14, -1, 31], e);
      p.gunDir = norm(lerp3(REST.gunDir, [0.2, 0.6, 0.5], e));
      p.handL = lerp3(REST.handL, [-6, 12, 33], e);
      p.aura = Math.min(1, t * 1.25);
      p.auraPhase = i / n;
      p.glow = 0.2 + 0.7 * e;
      p.expr = 'focus';
      return p;
    },
  },
  {
    name: 'super_attack', dirs: D8, frames: 8, fps: 16, loop: false, layer: 'full',
    description: 'Super : rafale de cinq projectiles en éventail',
    pose: (a, i) => {
      const p = aim(stance(a), pick([0, 0.3, 1.3, 1, 0.6, 0.35, 0.15, 0], i));
      p.footL = [-9, 3, 0];
      p.footR = [9, -4, 0];
      p.bob = -2;
      p.lean += 0.1;
      p.flash = pick([0, 0, 1.5, 0.6, 0, 0, 0, 0], i);
      p.fan = pick([0, 0, 1, 0.75, 0.4, 0, 0, 0], i);
      p.glow = pick([0.8, 1, 1, 0.7, 0.4, 0.2, 0, 0], i);
      p.expr = 'focus';
      return p;
    },
  },
  {
    name: 'super_recovery', dirs: D8, frames: 6, fps: 12, loop: false, layer: 'full',
    description: 'Récupération après le super',
    pose: (a, i, n) => {
      const t = ease(tOnce(i, n));
      const from = aim(stance(a));
      const p = stance(a);
      p.footL = lerp3([-9, 3, 0], REST.footL, t);
      p.footR = lerp3([9, -4, 0], REST.footR, t);
      p.bob = lerp(-2, 0, t);
      p.handR = lerp3(from.handR, REST.handR, t);
      p.handL = lerp3(from.handL, REST.handL, t);
      p.gunDir = norm(lerp3(from.gunDir, REST.gunDir, t));
      p.smoke = pick([1, 0.8, 0.6, 0.4, 0.2, 0], i);
      p.headPitch = 0.12 * Math.sin(t * Math.PI);
      return p;
    },
  },
  {
    name: 'death', dirs: D8, frames: 12, fps: 14, loop: false, layer: 'full',
    description: "Élimination : touché, recule, tombe sur le dos (garder la dernière image)",
    pose: (a, i) => {
      const p = stance(a);
      const pitch = pick([0, 0, -0.15, -0.45, -0.85, -1.2, -1.5, -1.38, -1.5, -1.5, -1.5, -1.5], i);
      const fp = -pitch / 1.5;
      p.bodyPitch = pitch;
      p.lean = pick([-0.26, -0.31, -0.28, -0.2, -0.1, 0, 0, 0, 0, 0, 0, 0], i);
      p.white = pick([0.9, 0.35, 0, 0], i);
      p.shift = [0, pick([-1, -2, -2, -2, -2, -2, -2, -2, -2, -2, -2, -2], i) + (36 + 14 * Math.max(0, -Math.cos(a))) * fp + 7 * Math.sin(fp * Math.PI)];
      const spread = Math.min(1, i / 4);
      p.handL = lerp3(REST.handL, [-21, 4, 44], spread);
      p.handR = lerp3(REST.handR, [20, 6, 44], spread);
      p.gunDir = norm(lerp3(REST.gunDir, [0.4, 0.3, 0.6], spread));
      p.footL = [-6.5, 1, 0];
      p.footR = i === 1 || i === 2 ? [6, 4, 2.5] : [6.5, 0, 0];
      p.headPitch = pick([-0.25, -0.3, -0.2, -0.1, 0, 0.15, 0.25, 0.1, 0.15, 0.15, 0.15, 0.15], i);
      p.headYaw = i >= 8 ? 0.25 : 0;
      p.expr = i < 7 ? 'hurt' : 'ko';
      return p;
    },
  },
  {
    name: 'victory', dirs: DOWN, frames: 12, fps: 10, loop: false, loopFrom: 4, layer: 'full',
    description: 'Victoire : pistolet levé, poing qui bat la mesure (boucler sur les images 4 à 11)',
    pose: (a, i) => {
      const p = stance(a);
      const up = Math.min(1, i / 3);
      const e = ease(up);
      p.handR = lerp3(REST.handR, [11, 5, 60], e);
      p.gunDir = norm(lerp3(REST.gunDir, [0.1, 0.25, 1], e));
      const pump = i < 4 ? 0 : Math.sin(((i - 4) / 8) * Math.PI * 4);
      p.handL = lerp3(REST.handL, [-12, 7, 46 + 5 * pump], e);
      p.bob = i < 4 ? 0 : -1 + 1 * Math.abs(pump);
      p.headPitch = -0.2 * e;
      p.expr = i < 2 ? 'angry' : 'happy';
      p.glow = i >= 4 ? 0.25 : 0;
      return p;
    },
  },
  {
    name: 'defeat', dirs: DOWN, frames: 10, fps: 8, loop: false, layer: 'full',
    description: 'Défaite : épaules qui tombent, tête basse (garder la dernière image)',
    pose: (a, i, n) => {
      const t = ease(tOnce(i, n));
      const p = stance(a);
      p.lean = 0.35 * t;
      p.headPitch = 0.55 * t;
      p.bob = -3.5 * t;
      p.handL = lerp3(REST.handL, [-13, 6, 21], t);
      p.handR = lerp3(REST.handR, [12, 8, 21.5], t);
      p.gunDir = norm(lerp3(REST.gunDir, [0.1, 0.3, -1], t));
      p.expr = t > 0.3 ? 'sad' : 'angry';
      return p;
    },
  },

  // ── Couches combinables : jambes (déplacement) + buste (visée/tir)
  {
    name: 'legs_idle', dirs: D8, frames: 8, fps: 8, loop: true, layer: 'lower',
    description: "Couche JAMBES à l'arrêt (à combiner avec torso_*)",
    pose: (a, i, n) => {
      const p = breathe(stance(a), tLoop(i, n));
      p.layer = 'lower';
      return p;
    },
  },
  {
    name: 'legs_walk', dirs: D8, frames: 8, fps: 10, loop: true, layer: 'lower',
    description: 'Couche JAMBES en marche (direction = déplacement)',
    pose: (a, i, n) => {
      const p = gait(stance(a), tLoop(i, n), false, false);
      p.layer = 'lower';
      return p;
    },
  },
  {
    name: 'legs_run', dirs: D8, frames: 8, fps: 14, loop: true, layer: 'lower',
    description: 'Couche JAMBES en course (direction = déplacement)',
    pose: (a, i, n) => {
      const p = gait(stance(a), tLoop(i, n), true, false);
      p.layer = 'lower';
      return p;
    },
  },
  {
    name: 'torso_aim', dirs: D8, frames: 6, fps: 8, loop: true, layer: 'upper',
    description: 'Couche BUSTE en visée (direction = tir)',
    pose: (a, i, n) => {
      const p = aim(stance(a));
      p.bob = 0;
      p.headPitch = 0.02 * Math.sin(tLoop(i, n) * Math.PI * 2);
      p.layer = 'upper';
      return p;
    },
  },
  {
    name: 'torso_shoot', dirs: D8, frames: 6, fps: 20, loop: false, layer: 'upper',
    description: 'Couche BUSTE en tir (direction = tir)',
    pose: (a, i) => {
      const p = aim(stance(a), pick([0.7, 1, 0.7, 0.4, 0.15, 0], i));
      p.flash = pick([1.1, 0.55, 0, 0, 0, 0], i);
      p.layer = 'upper';
      return p;
    },
  },
  {
    name: 'torso_reload', dirs: D8, frames: 12, fps: 14, loop: false, layer: 'upper',
    description: 'Couche BUSTE en rechargement (pour recharger en courant)',
    pose: (a, i, n) => {
      const p = reloadPose(a, tOnce(i, n));
      p.layer = 'upper';
      return p;
    },
  },
];

/** Décalage vertical du buste à appliquer sur une image de jambes (respiration, foulée). */
export function legsBob(def: AnimDef, i: number): number {
  return def.pose(0, i, def.frames).bob;
}
