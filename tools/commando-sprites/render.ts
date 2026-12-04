import { ANCHOR, CELL, OUTLINE, SCALE, type Palette, type Pose, buildFrame, rgba } from './model.js';

/** Facteur d'échelle des effets par rapport au réglage d'origine (1,4). */
const FXK = SCALE / 1.4;

const TAU = Math.PI * 2;

function canvas(w = CELL, h = CELL): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const charC = canvas();
const outC = canvas();
const glowC = canvas();

/** Silhouette dilatée de `src`, remplie d'une couleur (contour extérieur épais). */
function dilate(dst: HTMLCanvasElement, src: HTMLCanvasElement, radius: number, color: string): void {
  const g = dst.getContext('2d')!;
  g.clearRect(0, 0, dst.width, dst.height);
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    g.drawImage(src, Math.cos(a) * radius, Math.sin(a) * radius);
  }
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, dst.width, dst.height);
  g.globalCompositeOperation = 'source-over';
}

/** Éclair de bouche : étoile allongée dans l'axe du canon. */
export function drawFlash(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, size: number): void {
  const l = Math.hypot(dx, dy);
  const ang = l < 0.25 ? -Math.PI / 2 : Math.atan2(dy, dx);
  const stretch = l < 0.25 ? 1 : 1 + Math.min(1, l) * 0.7;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.translate(size * 0.35 * (stretch - 1 + 0.4), 0);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.6);
  glow.addColorStop(0, 'rgba(255,236,170,0.75)');
  glow.addColorStop(1, 'rgba(255,170,40,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, size * 1.6, 0, TAU);
  ctx.fill();
  const layers: [number, string][] = [
    [1, '#ff8a1c'],
    [0.7, '#ffd24a'],
    [0.38, '#fffbe8'],
  ];
  for (const [k, col] of layers) {
    ctx.fillStyle = col;
    ctx.beginPath();
    const n = 8;
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * TAU;
      const long = i % 2 === 0;
      const along = Math.cos(a);
      const rr = (long ? (Math.abs(along) > 0.9 ? 1 : 0.62) : 0.3) * size * k;
      const sx = Math.cos(a) * rr * (along > 0 ? stretch : 0.8);
      const sy = Math.sin(a) * rr * 0.75;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Rafale du super : cinq traits d'énergie en éventail. */
function drawFan(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, k: number, pal: Palette): void {
  const base = Math.hypot(dx, dy) < 0.2 ? -Math.PI / 2 : Math.atan2(dy, dx);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const a = base + (i - 2) * 0.24;
    const L = (10 + (i === 2 ? 7 : 3)) * k * FXK;
    const x0 = x + Math.cos(a) * 3;
    const y0 = y + Math.sin(a) * 3;
    const x1 = x + Math.cos(a) * (3 + L);
    const y1 = y + Math.sin(a) * (3 + L);
    ctx.shadowColor = pal.armorLight;
    ctx.shadowBlur = 6;
    ctx.strokeStyle = rgba(pal.armorLight, 0.95);
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSmoke(ctx: CanvasRenderingContext2D, x: number, y: number, k: number): void {
  if (k <= 0) return;
  const puffs: [number, number, number][] = [
    [0, -3, 2.6],
    [2.5, -7, 3.2],
    [-1, -11, 3.6],
  ];
  for (const [ox, oy, r] of puffs) {
    ctx.fillStyle = `rgba(200,205,220,${0.55 * k})`;
    ctx.beginPath();
    ctx.arc(x + ox * (1.4 - k * 0.4), y + oy * (1.5 - k * 0.5), r * (1.3 - k * 0.3), 0, TAU);
    ctx.fill();
  }
}

/** Halo d'énergie (super) : lueur douce derrière, étincelles autour. */
function drawAura(ctx: CanvasRenderingContext2D, cx: number, cy: number, k: number, phase: number, pal: Palette, front: boolean): void {
  if (k <= 0) return;
  if (!front) {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 44 * FXK);
    g.addColorStop(0, rgba(pal.armorLight, 0.55 * k));
    g.addColorStop(0.6, rgba(pal.armor, 0.22 * k));
    g.addColorStop(1, rgba(pal.armor, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 44 * FXK, 46 * FXK, 0, 0, TAU);
    ctx.fill();
  }
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + phase * 0.8;
    const inFront = Math.sin(a) > 0;
    if (inFront !== front) continue;
    if (i / n > k + 0.15) continue;
    const rise = (i * 0.37 + phase) % 1;
    const x = cx + Math.cos(a) * 26 * FXK;
    const y = cy + (Math.sin(a) * 12 + 16 - rise * 52) * FXK;
    const s = (1.6 + (i % 3) * 0.7) * (1 - rise * 0.5);
    ctx.globalAlpha = Math.min(1, k * 1.4) * (1 - rise * 0.6);
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : pal.armorLight;
    ctx.beginPath();
    ctx.moveTo(x, y - s * 1.8);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x, y + s * 1.8);
    ctx.lineTo(x - s, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Dessine une image complète (personnage + effets attachés) dans une cellule. */
export function renderPose(cell: CanvasRenderingContext2D, pose: Pose, pal: Palette): void {
  const fr = buildFrame(pose, pal);
  cell.clearRect(0, 0, CELL, CELL);

  // Personnage seul
  const c = charC.getContext('2d')!;
  c.clearRect(0, 0, CELL, CELL);
  fr.prims.sort((a, b) => a.d - b.d);
  for (const pr of fr.prims) pr.draw(c);
  if (pose.white > 0) {
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = `rgba(255,255,255,${pose.white})`;
    c.fillRect(0, 0, CELL, CELL);
    c.globalCompositeOperation = 'source-over';
  }

  dilate(outC, charC, 2.3, OUTLINE);

  drawAura(cell, fr.center.x, fr.center.y, pose.aura, pose.auraPhase, pal, false);

  cell.save();
  cell.globalAlpha = pose.alpha;
  if (pose.glow > 0) {
    dilate(glowC, charC, 3.6, pal.armorLight);
    cell.save();
    cell.filter = 'blur(1.6px)';
    cell.globalAlpha = pose.alpha * Math.min(1, pose.glow);
    cell.drawImage(glowC, 0, 0);
    cell.restore();
  }
  cell.drawImage(outC, 0, 0);
  cell.drawImage(charC, 0, 0);
  cell.restore();

  // Effets devant le personnage
  // Un canon qui pointe vers le haut de l'écran est caché par le corps : l'éclair reste visible quand même.
  if (pose.flash > 0) drawFlash(cell, fr.muzzle.x, fr.muzzle.y, fr.muzzleDir.x, fr.muzzleDir.y, 7.5 * FXK * pose.flash);
  if (pose.fan > 0) drawFan(cell, fr.muzzle.x, fr.muzzle.y, fr.muzzleDir.x, fr.muzzleDir.y, pose.fan, pal);
  drawSmoke(cell, fr.muzzle.x, fr.muzzle.y, pose.smoke);
  drawAura(cell, fr.center.x, fr.center.y, pose.aura, pose.auraPhase, pal, true);
  void ANCHOR;
}
