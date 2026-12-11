/**
 * HUD de partie : jauges circulaires des joueurs (proportions de la jauge de Brawlhalla) dans les
 * coins de l'écran (2 à 4 joueurs), et chrono en haut au centre. Rien d'autre à l'écran que l'arène.
 *
 * Jauge : disque de 80 px (3,9 % de la largeur) avec la tête du Commando qui dépasse par le haut ;
 * demi-lune épaisse = vie ; arc fin violet = super ; 3 pastilles = munitions ; chiffre = manches gagnées.
 */
import type { Renderer, SpriteSheet } from '../engine';
import type { Shape } from './config';
import { DISPLAY_FONT, THEME, UI_FONT, drawShape } from './ui';

export const GAUGE = {
  diameter: 80,
  margin: 64,
  /** Vie : du bas (côté extérieur) vers le haut du côté intérieur. Degrés, 0 = droite, sens horaire. */
  hp: { from: 125, to: -35 },
  super: { from: 158, to: 250 },
  ammo: [-52, -70, -88],
} as const;

const R = GAUGE.diameter / 2;
const INK = '#06080d';
const SUPER = '#b46cff';

export interface GaugeState {
  hp: number;
  maxHp: number;
  /** Vie affichée juste avant le dernier coup (traînée blanche qui se résorbe). */
  trail: number;
  ammo: number;
  maxAmmo: number;
  /** 0 à 1 : avancement de la munition en recharge. */
  reload: number;
  /** 0 à 1. */
  superFrac: number;
  wins: number;
}

export interface GaugeLook {
  color: string;
  dark: string;
  glow: string;
}

const rad = (deg: number): number => (deg * Math.PI) / 180;

/**
 * Centre de la jauge d'un joueur : J1 en bas à gauche, J2 en bas à droite (comme en duel),
 * J3 en haut à droite et J4 en haut à gauche, du côté de leur trappe (le chrono reste seul en haut au centre).
 */
export function gaugeCenter(r: Renderer, idx: number): { x: number; y: number } {
  const off = GAUGE.margin + R + 6;
  const top = idx >= 2;
  return { x: isRightSide(idx) ? r.width - off : off, y: top ? GAUGE.margin + R + 30 : r.height - GAUGE.margin - R };
}

/** Jauges du côté droit (dessinées en miroir) : J2 et J3. */
const isRightSide = (idx: number): boolean => idx === 1 || idx === 2;

/** Étiquette à côté de la jauge, côté intérieur : repère de forme, nom, et HUMAIN ou BOT (avec le niveau). */
export function drawGaugeTag(r: Renderer, idx: number, look: GaugeLook & { head: Shape }, name: string, role: string, alive: boolean): void {
  const { ctx } = r;
  const { x: cx, y: cy } = gaugeCenter(r, idx);
  const mirror = isRightSide(idx);
  const x = cx + (mirror ? -1 : 1) * (R + 36);
  const align: CanvasTextAlign = mirror ? 'right' : 'left';
  ctx.save();
  ctx.globalAlpha = alive ? 1 : 0.55;
  ctx.font = `900 24px ${UI_FONT}`;
  const sx = mirror ? x - 8 : x + 8;
  const tx = mirror ? x - 22 : x + 22;
  drawShape(ctx, look.head, sx, cy - 12, 7, look.color, INK, 3);
  ctx.textAlign = align;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.strokeText(name, tx, cy - 4);
  ctx.fillStyle = look.color;
  ctx.fillText(name, tx, cy - 4);
  ctx.font = `800 18px ${UI_FONT}`;
  ctx.lineWidth = 5;
  ctx.strokeText(role, tx, cy + 22);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(role, tx, cy + 22);
  ctx.restore();
}

/** Arc de `a` vers `b` (degrés). En miroir (J2), les angles sont reflétés gauche ↔ droite. */
function arcPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, a: number, b: number, mirror: boolean): void {
  const m = (d: number): number => (mirror ? 180 - d : d);
  const ma = m(a);
  const mb = m(b);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, rad(ma), rad(mb), mb < ma);
}

function strokeArc(ctx: CanvasRenderingContext2D, cx: number, cy: number, a: number, b: number, mirror: boolean, color: string, width: number, alpha = 1, radius = R): void {
  if (a === b) return;
  arcPath(ctx, cx, cy, radius, a, b, mirror);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function drawGauge(r: Renderer, idx: number, look: GaugeLook, sheet: SpriteSheet, st: GaugeState, time: number): void {
  const { ctx } = r;
  const { x: cx, y: cy } = gaugeCenter(r, idx);
  const mirror = isRightSide(idx);
  const low = st.hp > 0 && st.hp <= st.maxHp * 0.25;
  const ready = st.superFrac >= 1;
  ctx.save();
  ctx.lineCap = 'round';

  // Halo du super prêt
  if (ready) {
    const g = ctx.createRadialGradient(cx, cy, R, cx, cy, R + 22);
    g.addColorStop(0, `rgba(180,108,255,${0.35 + 0.15 * Math.sin(time * 6)})`);
    g.addColorStop(1, 'rgba(180,108,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, R + 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Disque
  ctx.fillStyle = INK;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.arc(cx, cy, R + 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  const disc = ctx.createRadialGradient(cx, cy - R * 0.3, 2, cx, cy, R);
  disc.addColorStop(0, look.dark);
  disc.addColorStop(1, '#0b0d14');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = look.color;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Tête du Commando (image d'attente animée) : découpée par le disque, sauf vers le haut.
  const anim = sheet.anim(st.hp > 0 ? 'idle_down' : 'defeat_down');
  const rect = anim.rects[Math.floor(time * anim.fps) % anim.frames]!;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R - 3, 0, Math.PI * 2);
  ctx.rect(cx - R - 20, cy - R - 40, R * 2 + 40, R + 40);
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sheet.image, rect[0] + 14, rect[1] + 8, 68, 68, cx - 54, cy - 66, 108, 108);
  ctx.restore();

  // Vie : demi-lune
  const { from, to } = GAUGE.hp;
  const at = (f: number): number => from + (to - from) * Math.max(0, Math.min(1, f));
  strokeArc(ctx, cx, cy, from, to, mirror, INK, 17);
  strokeArc(ctx, cx, cy, from, to, mirror, 'rgba(255,255,255,0.14)', 10);
  const f = st.hp / st.maxHp;
  if (st.trail > st.hp) strokeArc(ctx, cx, cy, at(f), at(st.trail / st.maxHp), mirror, '#ffffff', 10, 0.9);
  if (st.hp > 0) {
    const col = low ? THEME.danger : look.color;
    strokeArc(ctx, cx, cy, from, at(f), mirror, col, 10, low ? 0.75 + 0.25 * Math.sin(time * 2 * Math.PI) : 1);
    strokeArc(ctx, cx, cy, from, at(f), mirror, '#ffffff', 2.5, 0.35, R + 2.5);
  }

  // Super : arc fin du côté opposé
  const s = GAUGE.super;
  strokeArc(ctx, cx, cy, s.from, s.to, mirror, INK, 11);
  strokeArc(ctx, cx, cy, s.from, s.to, mirror, 'rgba(180,108,255,0.22)', 5);
  if (st.superFrac > 0) strokeArc(ctx, cx, cy, s.from, s.from + (s.to - s.from) * Math.min(1, st.superFrac), mirror, SUPER, 5);

  // Munitions : 3 pastilles
  GAUGE.ammo.forEach((a, i) => {
    const t = rad(mirror ? 180 - a : a);
    const px = cx + (R + 9) * Math.cos(t);
    const py = cy + (R + 9) * Math.sin(t);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(px, py, 7.5, 0, Math.PI * 2);
    ctx.fill();
    const full = i < st.ammo;
    const filling = i === st.ammo && st.reload > 0;
    ctx.fillStyle = full || filling ? look.glow : 'rgba(255,255,255,0.15)';
    ctx.globalAlpha = filling ? 0.2 + 0.45 * st.reload : 1;
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  });

  // Manches gagnées
  const nx = cx + (mirror ? 34 : -34);
  ctx.font = `400 34px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.strokeText(String(st.wins), nx, cy + 46);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(st.wins), nx, cy + 46);
  ctx.restore();
}

/** Chrono en haut au centre ; rouge (et clignotant) dans les 10 dernières secondes. */
export function drawChrono(r: Renderer, seconds: number, urgent: boolean, time: number): void {
  const { ctx } = r;
  const text = urgent ? String(seconds).padStart(2, '0') : String(seconds);
  ctx.save();
  ctx.font = `400 60px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 12;
  ctx.strokeText(text, r.width / 2, 92);
  ctx.fillStyle = urgent && Math.floor(time * 4) % 2 === 0 ? THEME.danger : '#ffffff';
  ctx.fillText(text, r.width / 2, 92);
  ctx.restore();
}
