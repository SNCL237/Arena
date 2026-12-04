/**
 * Commando — modèle procédural en 3/4 vue de dessus.
 *
 * Le personnage est un petit squelette 3D (bassin, buste, tête, bras, jambes, pistolet)
 * projeté par une caméra orthographique placée au-dessus et devant lui. Chaque pièce est
 * dessinée en vectoriel (contour net, dégradé doux), puis triée par profondeur. Une seule
 * définition sert pour toutes les directions et toutes les couleurs : seules les teintes
 * d'armure changent d'une variante à l'autre.
 */

export type V3 = [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const ease = (t: number): number => t * t * (3 - 2 * t);
const TAU = Math.PI * 2;

/** Penche vers l'avant (+) autour de l'axe droite-gauche. */
const leanF = (p: V3, a: number): V3 => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0], p[1] * c + p[2] * s, -p[1] * s + p[2] * c];
};
/** Penche vers la droite du personnage (+). */
const rollR = (p: V3, a: number): V3 => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
};
/** Tourne autour de la verticale (+ : l'avant part vers la gauche du personnage). */
const yaw = (p: V3, a: number): V3 => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
};

// ───────────────────────────── Couleurs ─────────────────────────────

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex(r: number, g: number, b: number): string {
  const c = (v: number): string => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}
export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return toHex(lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t));
}
export const shade = (h: string, k: number): string => (k >= 0 ? mix(h, '#ffffff', k) : mix(h, '#000000', -k));
export function rgba(h: string, a: number): string {
  const [r, g, b] = hexToRgb(h);
  return `rgba(${r},${g},${b},${a})`;
}

export interface Palette {
  /** Nom de fichier : commando_<name>.png */
  name: string;
  armor: string;
  armorDark: string;
  armorLight: string;
}

export const PALETTES: Palette[] = [
  { name: 'bleu', armor: '#2f6fe4', armorDark: '#1a3d98', armorLight: '#7fb6ff' },
  { name: 'orange', armor: '#ef8424', armorDark: '#a24d0c', armorLight: '#ffc47c' },
  { name: 'vert', armor: '#36a646', armorDark: '#1b6629', armorLight: '#94e69b' },
  { name: 'violet', armor: '#8a4ddb', armorDark: '#4f2890', armorLight: '#caa3ff' },
  { name: 'rouge', armor: '#dc363d', armorDark: '#8a1a22', armorLight: '#ff9b97' },
];

/** Couleurs communes à toutes les variantes : peau, cheveux, équipement, arme. */
const SKIN = '#8a5131';
const HAIR = '#2b2433';
const GEAR = '#3b3f56';
const BOOT = '#2a2c3c';
const GUN = '#4d5268';
export const OUTLINE = '#130f1b';

interface Mat {
  fill: string;
  light: string;
  dark: string;
  line: string;
  /** Intensité du reflet brillant (0 = mat). */
  gloss?: number;
}
const mat = (fill: string, light = 0.3, dark = 0.38, line = OUTLINE): Mat => ({
  fill,
  light: shade(fill, light),
  dark: shade(fill, -dark),
  line,
});

// ───────────────────────────── Pose ─────────────────────────────

export type Expr = 'angry' | 'hurt' | 'ko' | 'surprised' | 'focus' | 'happy' | 'sad';
export type Layer = 'full' | 'lower' | 'upper';

export interface Pose {
  /** Orientation en radians : 0 = vers le bas (face caméra), π/2 = droite, π = haut, 3π/2 = gauche. */
  facing: number;
  bob: number;
  lean: number;
  twist: number;
  bodyPitch: number;
  bodyRoll: number;
  pivotZ: number;
  /** Décalage au sol : [droite, avant] du personnage. */
  shift: [number, number];
  squash: number;
  footL: V3;
  footR: V3;
  handL: V3;
  handR: V3;
  gunDir: V3;
  headYaw: number;
  headPitch: number;
  expr: Expr;
  /** Éclair de bouche (0 à 1,5). */
  flash: number;
  /** Rafale en éventail du super (0 à 1). */
  fan: number;
  /** Chargeur hors de l'arme : position (espace du buste), ou null. */
  mag: V3 | null;
  magInGun: boolean;
  white: number;
  alpha: number;
  glow: number;
  aura: number;
  auraPhase: number;
  smoke: number;
  /** full : personnage entier ; lower : jambes + bassin ; upper : buste, tête, bras, arme. */
  layer: Layer;
}

export function stance(facing: number): Pose {
  return {
    facing,
    bob: 0,
    lean: 0,
    twist: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    pivotZ: 0,
    shift: [0, 0],
    squash: 1,
    footL: [-6, 0.5, 0],
    footR: [6, -0.5, 0],
    handL: [-16.5, 1, 26.5],
    handR: [13, 8, 28.5],
    gunDir: norm([-0.55, 0.7, -0.42]),
    headYaw: 0,
    headPitch: 0,
    expr: 'angry',
    flash: 0,
    fan: 0,
    mag: null,
    magInGun: true,
    white: 0,
    alpha: 1,
    glow: 0,
    aura: 0,
    auraPhase: 0,
    smoke: 0,
    layer: 'full',
  };
}

// ───────────────────────────── Dimensions du personnage ─────────────────────────────

const HIP = 21;
const PELVIS: V3 = [0, 0, HIP];
const NECK: V3 = [0, 0.5, 46];
const TORSO_C: V3 = [0, 0, 35];
const TORSO_R: V3 = [13.5, 9, 11.8];
const SHOULDER_L: V3 = [-14, 0, 42];
const SHOULDER_R: V3 = [14, 0, 42];
const HIP_L: V3 = [-6, 0, HIP - 1.5];
const HIP_R: V3 = [6, 0, HIP - 1.5];
const UPPER_ARM = 11;
const FOREARM = 11;
const THIGH = 11.5;
const SHIN = 10.5;
const HEAD_C: V3 = [0, 3.8, 54];
const HEAD_R = 13.4;
const AFRO_C: V3 = [0, -4.2, 61.6];
const AFRO_R = 14;

/** Boucles de la coupe afro : points répartis sur la sphère, sauf à l'endroit du visage. */
const AFRO_BLOBS: { d: V3; r: number }[] = (() => {
  const out: { d: V3; r: number }[] = [];
  const n = 86;
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * (i + 0.5)) / n;
    const rr = Math.sqrt(1 - z * z);
    const th = ga * i;
    const d: V3 = [Math.cos(th) * rr, Math.sin(th) * rr, z];
    const face = d[1] > 0.2 && d[2] < 0.66;
    const tooLow = d[2] < -0.4 && d[1] > -0.25;
    const nape = d[2] < -0.78;
    if (face || tooLow || nape) continue;
    out.push({ d, r: 4.6 + ((i * 37) % 10) / 10 * 1.6 });
  }
  return out;
})();

// ───────────────────────────── Caméra ─────────────────────────────

export const CELL = 128;
const ELEV = (65 * Math.PI) / 180;
const SE = Math.sin(ELEV);
const CE = Math.cos(ELEV);
export const SCALE = 1.2;
/** Le point (0, 0, 30) du personnage, au milieu du corps, tombe au centre de la cellule. */
const ANCHOR_Z = 33;
export const ANCHOR = { x: CELL / 2, y: CELL / 2 };
const CAM: V3 = [0, -CE, SE];
const LIGHT: V3 = norm([-0.5, 0.15, 1]);
/** Direction de la lumière à l'écran (vers le haut-gauche). */
const L2 = (() => {
  const x = LIGHT[0];
  const y = -(LIGHT[1] * SE + LIGHT[2] * CE);
  const l = Math.hypot(x, y);
  return [x / l, y / l] as const;
})();
const OW = 0.95; // demi-épaisseur des traits intérieurs (px)

interface P2 {
  x: number;
  y: number;
  d: number;
}
const proj = (w: V3): P2 => ({
  x: ANCHOR.x + SCALE * w[0],
  y: ANCHOR.y - SCALE * (w[1] * SE + (w[2] - ANCHOR_Z) * CE),
  d: -w[1] * CE + w[2] * SE,
});

// ───────────────────────────── Primitives dessinées ─────────────────────────────

interface Prim {
  d: number;
  lower?: boolean;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

function linGrad(ctx: CanvasRenderingContext2D, cx: number, cy: number, ext: number, m: Mat): CanvasGradient {
  const g = ctx.createLinearGradient(cx + L2[0] * ext, cy + L2[1] * ext, cx - L2[0] * ext, cy - L2[1] * ext);
  g.addColorStop(0, m.light);
  g.addColorStop(0.42, m.fill);
  g.addColorStop(1, m.dark);
  return g;
}

function sphere(c: V3, r: number, m: Mat, bias = 0, extra?: (ctx: CanvasRenderingContext2D) => void, ow = OW): Prim {
  const p = proj(c);
  const R = r * SCALE;
  return {
    d: p.d + bias,
    draw(ctx) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, R, 0, TAU);
      if (ow > 0) {
        ctx.lineWidth = ow * 2;
        ctx.strokeStyle = m.line;
        ctx.stroke();
      }
      const g = ctx.createRadialGradient(p.x + L2[0] * R * 0.45, p.y + L2[1] * R * 0.45, R * 0.08, p.x, p.y, R * 1.05);
      g.addColorStop(0, m.light);
      g.addColorStop(0.5, m.fill);
      g.addColorStop(1, m.dark);
      ctx.fillStyle = g;
      ctx.fill();
      if (m.gloss) gloss(ctx, p.x, p.y, R, m.gloss);
      extra?.(ctx);
    },
  };
}

/** Reflet brillant (armure, gants) : petit ovale clair vers la lumière. */
function gloss(ctx: CanvasRenderingContext2D, x: number, y: number, R: number, k: number): void {
  ctx.save();
  ctx.fillStyle = `rgba(255,255,255,${k})`;
  ctx.beginPath();
  ctx.ellipse(x + L2[0] * R * 0.48, y + L2[1] * R * 0.48, R * 0.3, R * 0.18, Math.atan2(L2[1], L2[0]) + Math.PI / 2, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function capsulePath(ctx: CanvasRenderingContext2D, a: P2, b: P2, R: number): void {
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.beginPath();
  ctx.arc(b.x, b.y, R, ang - Math.PI / 2, ang + Math.PI / 2);
  ctx.arc(a.x, a.y, R, ang + Math.PI / 2, ang + (3 * Math.PI) / 2);
  ctx.closePath();
}

function capsule(a: V3, b: V3, r: number, m: Mat, bias = 0, extra?: (ctx: CanvasRenderingContext2D, pa: P2, pb: P2) => void): Prim {
  const pa = proj(a);
  const pb = proj(b);
  const R = r * SCALE;
  return {
    d: (pa.d + pb.d) / 2 + bias,
    draw(ctx) {
      capsulePath(ctx, pa, pb, R);
      ctx.lineWidth = OW * 2;
      ctx.strokeStyle = m.line;
      ctx.stroke();
      const ext = R + Math.abs((pb.x - pa.x) * L2[0] + (pb.y - pa.y) * L2[1]) / 2;
      ctx.fillStyle = linGrad(ctx, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2, ext, m);
      ctx.fill();
      extra?.(ctx, pa, pb);
    },
  };
}

function hull(pts: { x: number; y: number }[]): { x: number; y: number }[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cr = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: { x: number; y: number }[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cr(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: { x: number; y: number }[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!;
    while (upper.length >= 2 && cr(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function polyPath(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  ctx.beginPath();
  pts.forEach((q, i) => (i === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
  ctx.closePath();
}

/** Ellipsoïde : centre et trois demi-axes, déjà en coordonnées du monde. */
function ellipsoid(c: V3, ax: V3, ay: V3, az: V3, m: Mat, bias = 0, extra?: (ctx: CanvasRenderingContext2D) => void): Prim {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 20; i++) {
    const u = (i / 20) * TAU;
    for (let j = -4; j <= 4; j++) {
      const v = (j / 4) * (Math.PI / 2);
      const w = add(add(add(c, mul(ax, Math.cos(v) * Math.cos(u))), mul(ay, Math.cos(v) * Math.sin(u))), mul(az, Math.sin(v)));
      const q = proj(w);
      pts.push({ x: q.x, y: q.y });
    }
  }
  const h = hull(pts);
  const pc = proj(c);
  let ext = 0;
  for (const q of h) ext = Math.max(ext, Math.abs((q.x - pc.x) * L2[0] + (q.y - pc.y) * L2[1]));
  return {
    d: pc.d + bias,
    draw(ctx) {
      polyPath(ctx, h);
      ctx.lineJoin = 'round';
      ctx.lineWidth = OW * 2;
      ctx.strokeStyle = m.line;
      ctx.stroke();
      ctx.fillStyle = linGrad(ctx, pc.x, pc.y, ext, m);
      ctx.fill();
      if (m.gloss) gloss(ctx, pc.x, pc.y, ext * 0.85, m.gloss);
      extra?.(ctx);
    },
  };
}

/** Pavé : centre et trois demi-axes du monde. Chaque face visible est éclairée selon son orientation. */
function box(c: V3, ax: V3, ay: V3, az: V3, m: Mat, bias = 0, emissive = false): Prim {
  const corners: V3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    corners.push(add(add(add(c, mul(ax, sx)), mul(ay, sy)), mul(az, sz)));
  }
  const pc = corners.map(proj);
  const h = hull(pc);
  const faces: { n: V3; idx: number[] }[] = [];
  const axes = [ax, ay, az];
  for (let k = 0; k < 3; k++) {
    for (const sgn of [-1, 1]) {
      const n = norm(mul(axes[k]!, sgn));
      const idx = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => (((i >> (2 - k)) & 1) === 1 ? 1 : -1) === sgn);
      // ordre autour de la face
      const [a, b, cc, d] = idx as [number, number, number, number];
      faces.push({ n, idx: [a, b, d, cc] });
    }
  }
  const center = proj(c);
  return {
    d: center.d + bias,
    draw(ctx) {
      polyPath(ctx, h);
      ctx.lineJoin = 'round';
      ctx.lineWidth = OW * 2;
      ctx.strokeStyle = m.line;
      ctx.stroke();
      for (const f of faces) {
        if (dot(f.n, CAM) <= 0.02) continue;
        const k = dot(f.n, LIGHT);
        ctx.fillStyle = emissive ? m.light : k > 0.55 ? m.light : k > 0.05 ? m.fill : m.dark;
        polyPath(ctx, f.idx.map((i) => pc[i]!));
        ctx.fill();
        ctx.lineWidth = 0.6;
        ctx.strokeStyle = rgba(OUTLINE, 0.55);
        ctx.stroke();
      }
    },
  };
}

// ───────────────────────────── Squelette ─────────────────────────────

function ik(a: V3, target: V3, l1: number, l2: number, pole: V3): { mid: V3; end: V3 } {
  let d = sub(target, a);
  let dist = len(d);
  const maxR = l1 + l2 - 0.05;
  let end = target;
  if (dist > maxR) {
    d = mul(norm(d), maxR);
    end = add(a, d);
    dist = maxR;
  }
  dist = Math.max(dist, 0.5);
  const dir = norm(d);
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let po = sub(pole, mul(dir, dot(pole, dir)));
  if (len(po) < 1e-4) po = [0, 0, 1];
  po = norm(po);
  return { mid: add(add(a, mul(dir, x)), mul(po, h)), end };
}

export interface Frame {
  prims: Prim[];
  muzzle: P2;
  muzzleDir: { x: number; y: number; z: number };
  gunDirW: V3;
  muzzleW: V3;
  center: P2;
}

export function buildFrame(p: Pose, pal: Palette): Frame {
  const f: V3 = [Math.sin(p.facing), -Math.cos(p.facing), 0];
  const r: V3 = [f[1], -f[0], 0];
  const body = (q: V3): V3 => {
    let x = sub(q, [0, 0, p.pivotZ]);
    x = [x[0], x[1], x[2] * p.squash];
    x = leanF(x, p.bodyPitch);
    x = rollR(x, p.bodyRoll);
    x = add(x, [p.shift[0], p.shift[1], p.pivotZ]);
    return [r[0] * x[0] + f[0] * x[1], r[1] * x[0] + f[1] * x[1], x[2]];
  };
  const upper = (q: V3): V3 => {
    let x = sub(q, PELVIS);
    x = yaw(x, p.twist);
    x = leanF(x, p.lean);
    return body(add(add(x, PELVIS), [0, 0, p.bob]));
  };
  const hip = (q: V3): V3 => body(add(q, [0, 0, p.bob]));
  const head = (q: V3): V3 => {
    let x = sub(q, NECK);
    x = leanF(x, p.headPitch);
    x = yaw(x, p.headYaw);
    return upper(add(x, NECK));
  };
  const dirOf = (fn: (q: V3) => V3, at: V3, d: V3): V3 => sub(fn(add(at, d)), fn(at));

  const armor = mat(pal.armor, 0.32, 0.36);
  const armorG: Mat = { ...mat(pal.armor, 0.36, 0.4), gloss: 0.45 };
  const gearG: Mat = { ...mat(GEAR, 0.28, 0.38), gloss: 0.18 };
  const armorDk = mat(pal.armorDark, 0.25, 0.35);
  const suit = mat(mix(pal.armor, pal.armorDark, 0.5), 0.28, 0.35);
  const skin = mat(SKIN, 0.3, 0.32);
  const skinG: Mat = { ...skin, gloss: 0.12 };
  const hairM = mat(HAIR, 0.3, 0.3);
  const gear = mat(GEAR, 0.25, 0.35);
  const boot = mat(BOOT, 0.22, 0.3);
  const gunM = mat(GUN, 0.3, 0.38);
  const glowM = mat(pal.armorLight, 0.45, 0.1);

  const prims: Prim[] = [];

  // ── Jambes
  const lowerStart = prims.length;
  for (const side of [-1, 1] as const) {
    const hipJ = hip(side < 0 ? HIP_L : HIP_R);
    const foot = side < 0 ? p.footL : p.footR;
    const ankleB: V3 = add(foot, [0, 0, 3.2]);
    const ankle = body(ankleB);
    const pole = dirOf(body, ankleB, [side * 0.15, 1, 0.1]);
    const leg = ik(hipJ, ankle, THIGH, SHIN, pole);
    prims.push(capsule(hipJ, leg.mid, 4.5, suit, 0));
    prims.push(capsule(leg.mid, leg.end, 4.1, suit, 0.2));
    prims.push(sphere(add(leg.mid, mul(norm(pole), 1.6)), 3.3, gear, 1.2));
    const bc = body(add(foot, [0, 1.6, 2.6]));
    prims.push(
      ellipsoid(bc, dirOf(body, foot, [4.3, 0, 0]), dirOf(body, foot, [0, 6.2, 0]), dirOf(body, foot, [0, 0, 3.1]), boot, -0.6),
    );
  }

  // ── Bassin et ceinture
  prims.push(
    ellipsoid(
      upper(add(PELVIS, [0, 0, 1.5])),
      dirOf(upper, PELVIS, [11, 0, 0]),
      dirOf(upper, PELVIS, [0, 8.2, 0]),
      dirOf(upper, PELVIS, [0, 0, 6.5]),
      suit,
      0,
    ),
  );

  for (let i = lowerStart; i < prims.length; i++) prims[i]!.lower = true;

  // ── Sac à dos
  const packC: V3 = [0, -10.5, 36];
  prims.push(box(upper(packC), dirOf(upper, packC, [7, 0, 0]), dirOf(upper, packC, [0, 3, 0]), dirOf(upper, packC, [0, 0, 7.5]), gear, 0));
  const packTop: V3 = [3.5, -11.5, 44.5];
  prims.push(box(upper(packTop), dirOf(upper, packTop, [2.2, 0, 0]), dirOf(upper, packTop, [0, 1.8, 0]), dirOf(upper, packTop, [0, 0, 2]), armorDk, 0.3));
  const packStripe: V3 = [0, -13.6, 36];
  prims.push(
    box(upper(packStripe), dirOf(upper, packStripe, [7.1, 0, 0]), dirOf(upper, packStripe, [0, 0.25, 0]), dirOf(upper, packStripe, [0, 0, 1.3]), armor, 0.4),
  );

  // ── Buste (armure + sangles + ceinture + emblème)
  const torsoAx = dirOf(upper, TORSO_C, [TORSO_R[0], 0, 0]);
  const torsoAy = dirOf(upper, TORSO_C, [0, TORSO_R[1], 0]);
  const torsoAz = dirOf(upper, TORSO_C, [0, 0, TORSO_R[2]]);
  const torsoW = upper(TORSO_C);
  const surf = (x: number, y: number, z: number): { p: P2; vis: number } => {
    const loc: V3 = [x, y, z];
    const n = norm([x / TORSO_R[0] ** 2, y / TORSO_R[1] ** 2, z / TORSO_R[2] ** 2]);
    const nW = norm(dirOf(upper, add(TORSO_C, loc), n));
    return { p: proj(upper(add(TORSO_C, loc))), vis: dot(nW, CAM) };
  };
  const curve = (ctx: CanvasRenderingContext2D, pts: { p: P2; vis: number }[], w: number, color: string): void => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    let open = false;
    ctx.beginPath();
    for (const q of pts) {
      if (q.vis > 0.08) {
        if (!open) ctx.moveTo(q.p.x, q.p.y);
        else ctx.lineTo(q.p.x, q.p.y);
        open = true;
      } else open = false;
    }
    ctx.stroke();
  };
  prims.push(
    ellipsoid(torsoW, torsoAx, torsoAy, torsoAz, { ...armor, gloss: 0.22 }, 0, (ctx) => {
      // Ceinture (taille)
      const belt: { p: P2; vis: number }[] = [];
      const bz = -8.2;
      const k = Math.sqrt(1 - (bz / TORSO_R[2]) ** 2) * 1.02;
      for (let i = 0; i <= 40; i++) {
        const u = (i / 40) * TAU;
        belt.push(surf(TORSO_R[0] * k * Math.cos(u), TORSO_R[1] * k * Math.sin(u), bz));
      }
      curve(ctx, belt, 3.6, OUTLINE);
      curve(ctx, belt, 2.4, GEAR);
      // Boucle de ceinture
      const buckle = surf(0, TORSO_R[1] * k, bz);
      if (buckle.vis > 0.2) {
        ctx.fillStyle = pal.armorLight;
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 0.8;
        ctx.fillRect(buckle.p.x - 2, buckle.p.y - 1.4, 4, 2.8);
        ctx.strokeRect(buckle.p.x - 2, buckle.p.y - 1.4, 4, 2.8);
      }
      // Sangles par-dessus les épaules
      for (const sx of [-5.2, 5.2]) {
        const kk = Math.sqrt(1 - (sx / TORSO_R[0]) ** 2);
        const pts: { p: P2; vis: number }[] = [];
        for (let i = 0; i <= 30; i++) {
          const th = -0.75 + (i / 30) * (Math.PI + 1.5);
          pts.push(surf(sx, TORSO_R[1] * kk * Math.cos(th), TORSO_R[2] * kk * Math.sin(th)));
        }
        curve(ctx, pts, 3.4, OUTLINE);
        curve(ctx, pts, 2.2, pal.armorDark);
      }
      // Plastron : ligne claire et emblème
      const plate: { p: P2; vis: number }[] = [];
      for (let i = 0; i <= 16; i++) {
        const u = Math.PI * 0.25 + (i / 16) * Math.PI * 0.5;
        const z = 2.5;
        const kk = Math.sqrt(1 - (z / TORSO_R[2]) ** 2);
        plate.push(surf(TORSO_R[0] * kk * Math.cos(u), TORSO_R[1] * kk * Math.sin(u), z));
      }
      curve(ctx, plate, 1.1, rgba(pal.armorLight, 0.75));
      const em = surf(0, TORSO_R[1] * 0.93, -1.5);
      if (em.vis > 0.25) {
        ctx.fillStyle = pal.armorLight;
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(em.p.x - 2.6, em.p.y - 1.6);
        ctx.lineTo(em.p.x, em.p.y + 1.2);
        ctx.lineTo(em.p.x + 2.6, em.p.y - 1.6);
        ctx.lineTo(em.p.x + 2.6, em.p.y + 0.4);
        ctx.lineTo(em.p.x, em.p.y + 3.2);
        ctx.lineTo(em.p.x - 2.6, em.p.y + 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }),
  );

  // ── Cou
  prims.push(capsule(upper([0, 0.8, 44]), head([0, 1.2, 49]), 4.4, skin, -1));

  // ── Tête, visage, oreilles
  const hc = head(HEAD_C);
  const faceDir = (d: V3): { p: P2; vis: number; n: V3 } => {
    const n = norm(d);
    const w = head(add(HEAD_C, mul(n, HEAD_R)));
    const nW = norm(sub(w, hc));
    return { p: proj(w), vis: dot(nW, CAM), n: nW };
  };
  const rightW = norm(dirOf(head, HEAD_C, [1, 0, 0]));
  prims.push(
    sphere(hc, HEAD_R, skinG, 0, (ctx) => drawFace(ctx, p.expr, faceDir, rightW)),
  );

  // ── Afro : cœur + boucles
  const afroW = head(AFRO_C);
  prims.push(sphere(afroW, AFRO_R, hairM, 0, undefined, 0));
  for (const b of AFRO_BLOBS) {
    const w = head(add(AFRO_C, mul(b.d, AFRO_R - 1.2)));
    prims.push(
      sphere(w, b.r, hairM, 0.01, (ctx) => {
        // boucles : un creux sombre et un reflet clair, sans contour dur
        const q = proj(w);
        const R = b.r * SCALE;
        ctx.strokeStyle = rgba(shade(HAIR, -0.45), 0.32);
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(q.x + 0.4, q.y + 0.5, R * 0.62, Math.PI * 0.1, Math.PI * 0.85);
        ctx.stroke();
        ctx.strokeStyle = rgba(shade(HAIR, 0.42), 0.35);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(q.x - 0.5, q.y - 0.5, R * 0.45, Math.PI * 1.05, Math.PI * 1.7);
        ctx.stroke();
      }, 0),
    );
  }

  // ── Bras
  const gripW = upper(p.handR);
  const gunDirW = norm(dirOf(upper, p.handR, p.gunDir));
  let sideW = cross(gunDirW, [0, 0, 1]);
  if (len(sideW) < 0.2) sideW = mul(r, -1);
  sideW = norm(sideW);
  const upW = norm(cross(sideW, gunDirW));
  for (const side of [-1, 1] as const) {
    const sh = side < 0 ? SHOULDER_L : SHOULDER_R;
    const hand = side < 0 ? p.handL : p.handR;
    const shW = upper(sh);
    const handW = upper(hand);
    const pole = dirOf(upper, sh, [side * 1, -0.7, -0.35]);
    const arm = ik(shW, handW, UPPER_ARM, FOREARM, pole);
    prims.push(capsule(shW, arm.mid, 3.9, skin, 0.6));
    prims.push(
      capsule(arm.mid, arm.end, 4.9, gearG, 0.9, (ctx, a, b) => {
        // bande colorée du protège-avant-bras
        const mx = lerp(a.x, b.x, 0.38);
        const my = lerp(a.y, b.y, 0.38);
        ctx.strokeStyle = pal.armor;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
        const R = 4.1 * SCALE;
        ctx.beginPath();
        ctx.moveTo(mx + Math.cos(ang) * R, my + Math.sin(ang) * R);
        ctx.lineTo(mx - Math.cos(ang) * R, my - Math.sin(ang) * R);
        ctx.stroke();
      }),
    );
    prims.push(sphere(arm.mid, 3.6, gearG, 1.0));
    prims.push(sphere(arm.end, 5.3, { ...mat(shade(GEAR, -0.12), 0.3, 0.3), gloss: 0.22 }, side > 0 ? 1.6 : 1.4));
    // Épaulière : grosse coque arrondie, posée sur l'épaule et inclinée vers l'extérieur
    const padC: V3 = add(sh, [side * 1.2, 0, 1.6]);
    prims.push(
      ellipsoid(
        upper(padC),
        dirOf(upper, padC, [side * 8.2, 0, -2.2]),
        dirOf(upper, padC, [0, 8.6, 0]),
        dirOf(upper, padC, [side * 1.6, 0, 6]),
        armorG,
        1.2,
        (ctx) => {
          // liseré sombre au bord de la coque
          const pts: { p: P2; vis: number }[] = [];
          for (let k = 0; k <= 24; k++) {
            const u = (k / 24) * TAU;
            const loc: V3 = add(padC, [side * 6.6 * Math.cos(u) * 0.95 - side * 1.6, 7 * Math.sin(u), -1.5 + 1.8 * Math.cos(u)]);
            pts.push({ p: proj(upper(loc)), vis: 1 });
          }
          ctx.strokeStyle = rgba(pal.armorDark, 0.55);
          ctx.lineWidth = 1;
          ctx.beginPath();
          pts.forEach((q, n) => (n === 0 ? ctx.moveTo(q.p.x, q.p.y) : ctx.lineTo(q.p.x, q.p.y)));
          ctx.stroke();
        },
      ),
    );
  }

  // ── Pistolet futuriste
  const G = (along: number, up: number, side = 0): V3 => add(add(add(gripW, mul(gunDirW, along)), mul(upW, up)), mul(sideW, side));
  prims.push(box(G(5.5, 2.4), mul(gunDirW, 7.2), mul(sideW, 2.3), mul(upW, 2.6), gunM, 1.3));
  prims.push(box(G(5, 5.3), mul(gunDirW, 5.5), mul(sideW, 1.5), mul(upW, 0.7), mat(shade(GUN, -0.2)), 1.35));
  prims.push(box(G(4, 2.6, 2.5), mul(gunDirW, 3.8), mul(sideW, 0.35), mul(upW, 1.1), glowM, 1.4, true));
  prims.push(box(G(4, 2.6, -2.5), mul(gunDirW, 3.8), mul(sideW, 0.35), mul(upW, 1.1), glowM, 1.4, true));
  prims.push(capsule(G(12.4, 2.4), G(16.6, 2.4), 1.7, mat(shade(GUN, -0.25)), 1.35));
  if (p.magInGun) prims.push(box(G(1, -2.8), mul(gunDirW, 1.5), mul(sideW, 1.6), mul(upW, 1.6), armorDk, 1.2));
  if (p.mag) {
    const mw = upper(p.mag);
    prims.push(box(mw, mul(norm(dirOf(upper, p.mag, [1, 0, 0])), 1.6), mul(norm(dirOf(upper, p.mag, [0, 1, 0])), 1.6), mul(norm(dirOf(upper, p.mag, [0, 0, 1])), 2.6), armorDk, 2));
  }

  const muzzleW = G(17.6, 2.4);
  const m2 = proj(muzzleW);
  const tip = proj(add(muzzleW, gunDirW));
  const kept = p.layer === 'full' ? prims : prims.filter((q) => (p.layer === 'lower') === (q.lower === true));
  return {
    prims: kept,
    muzzle: m2,
    muzzleDir: { x: tip.x - m2.x, y: tip.y - m2.y, z: dot(gunDirW, CAM) },
    gunDirW,
    muzzleW,
    center: proj(upper([0, 0, 36])),
  };
}

// ───────────────────────────── Visage ─────────────────────────────

type FaceFn = (d: V3) => { p: P2; vis: number; n: V3 };

function drawFace(ctx: CanvasRenderingContext2D, expr: Expr, at: FaceFn, rightW: V3): void {
  const ink = '#1a1218';
  for (const s of [-1, 1]) {
    const e = at([s * 0.36, 0.91, 0.17]);
    if (e.vis < 0.02) continue;
    const k = Math.min(1, (e.vis - 0.02) / 0.12);
    // Écrasement horizontal quand l'œil tourne vers le bord de la tête.
    const side = Math.abs(dot(e.n, rightW));
    const w = 3.2 * SCALE * (1 - side * 0.55);
    const h = 2.35 * SCALE;
    ctx.globalAlpha = k;
    if (expr === 'ko') {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(e.p.x - w * 0.8, e.p.y - h);
      ctx.lineTo(e.p.x + w * 0.8, e.p.y + h);
      ctx.moveTo(e.p.x + w * 0.8, e.p.y - h);
      ctx.lineTo(e.p.x - w * 0.8, e.p.y + h);
      ctx.stroke();
    } else if (expr === 'hurt') {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const dir = -s; // > <
      ctx.moveTo(e.p.x - w * 0.8 * dir, e.p.y - h);
      ctx.lineTo(e.p.x + w * 0.8 * dir, e.p.y);
      ctx.lineTo(e.p.x - w * 0.8 * dir, e.p.y + h);
      ctx.stroke();
    } else {
      const big = expr === 'surprised' ? 1.25 : 1;
      ctx.fillStyle = '#f4efe6';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(e.p.x, e.p.y, w * big, h * big, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = expr === 'focus' ? '#2a1a10' : ink;
      ctx.beginPath();
      ctx.ellipse(e.p.x + s * -0.25, e.p.y + 0.3, w * 0.55 * big, h * 0.8 * big, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(e.p.x - 0.5, e.p.y - 0.4, 0.7, 0, TAU);
      ctx.fill();
      if (expr === 'sad') {
        ctx.fillStyle = SKIN;
        ctx.fillRect(e.p.x - w * 1.3, e.p.y - h * 2.2, w * 2.6, h * 1.3);
      }
      // Paupière supérieure en colère : coupe le haut de l'œil
      if (expr === 'angry' || expr === 'focus') {
        ctx.fillStyle = SKIN;
        ctx.beginPath();
        ctx.moveTo(e.p.x - w * 1.3, e.p.y - h * 1.15 + (s > 0 ? -0.4 : 1.1));
        ctx.lineTo(e.p.x + w * 1.3, e.p.y - h * 1.15 + (s > 0 ? 1.1 : -0.4));
        ctx.lineTo(e.p.x + w * 1.3, e.p.y - h * 2.2);
        ctx.lineTo(e.p.x - w * 1.3, e.p.y - h * 2.2);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Sourcil
    const b0 = at([s * 0.56, 0.76, 0.43]);
    const b1 = at([s * 0.13, 0.9, expr === 'surprised' || expr === 'hurt' || expr === 'sad' ? 0.46 : expr === 'happy' ? 0.4 : 0.31]);
    ctx.strokeStyle = ink;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(b0.p.x, b0.p.y + (expr === 'surprised' ? -1 : 0));
    ctx.lineTo(b1.p.x, b1.p.y + (expr === 'angry' || expr === 'focus' ? 0.6 : -0.6));
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Nez et bouche
  const nose = at([0, 0.99, 0.02]);
  if (nose.vis > 0.2) {
    ctx.fillStyle = rgba(shade(SKIN, -0.35), 0.8);
    ctx.beginPath();
    ctx.ellipse(nose.p.x, nose.p.y, 1.4, 0.8, 0, 0, TAU);
    ctx.fill();
  }
  const mouth = at([0, 0.96, -0.15]);
  if (mouth.vis > 0.2) {
    ctx.strokeStyle = '#3a1c14';
    ctx.fillStyle = '#3a1c14';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (expr === 'hurt' || expr === 'surprised') {
      ctx.ellipse(mouth.p.x, mouth.p.y, 1.5, 1.2, 0, 0, TAU);
      ctx.fill();
    } else if (expr === 'ko') {
      ctx.moveTo(mouth.p.x - 2.2, mouth.p.y);
      ctx.quadraticCurveTo(mouth.p.x - 1, mouth.p.y - 1, mouth.p.x, mouth.p.y);
      ctx.quadraticCurveTo(mouth.p.x + 1, mouth.p.y + 1, mouth.p.x + 2.2, mouth.p.y);
      ctx.stroke();
    } else if (expr === 'happy') {
      ctx.moveTo(mouth.p.x - 2.8, mouth.p.y - 0.6);
      ctx.quadraticCurveTo(mouth.p.x, mouth.p.y + 2.6, mouth.p.x + 2.8, mouth.p.y - 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(mouth.p.x - 1.8, mouth.p.y - 0.4, 3.6, 0.8);
    } else if (expr === 'sad') {
      ctx.moveTo(mouth.p.x - 2, mouth.p.y + 0.6);
      ctx.quadraticCurveTo(mouth.p.x, mouth.p.y - 1.2, mouth.p.x + 2, mouth.p.y + 0.6);
      ctx.stroke();
    } else {
      ctx.moveTo(mouth.p.x - 2, mouth.p.y + 0.3);
      ctx.quadraticCurveTo(mouth.p.x, mouth.p.y - 0.7, mouth.p.x + 2, mouth.p.y + 0.3);
      ctx.stroke();
    }
  }
}

/** Décalage vertical à l'écran (px, cellule de 128) correspondant à un `bob` du bassin. */
export function bobToPx(b: number): number {
  return proj([0, 0, ANCHOR_Z + b]).y - proj([0, 0, ANCHOR_Z]).y;
}
