import { ANIMS, legsBob } from './anims.js';
import { CELL, PALETTES, type Palette, rgba, bobToPx } from './model.js';
import { drawFlash, renderPose } from './render.js';

/** Taille finale d'une cellule : on dessine en 128 px puis on réduit (bords plus doux). */
export const OUT = 96;
export const COLS = 32;
const K = OUT / CELL;

interface Placed {
  key: string;
  anim: string;
  direction: string | null;
  layer: string;
  col: number;
  row: number;
  frames: number;
  fps: number;
  loop: boolean;
  loopFrom?: number;
  description: string;
  upperOffsetY?: number[];
}

/** Disposition commune aux cinq couleurs : chaque séquence est d'un seul tenant, sur une seule ligne. */
export function layout(): { placed: Placed[]; rows: number } {
  const placed: Placed[] = [];
  let col = 0;
  let row = 0;
  for (const def of ANIMS) {
    const dirs = def.dirs ?? [null];
    for (const d of dirs) {
      if (col + def.frames > COLS) {
        col = 0;
        row++;
      }
      const pl: Placed = {
        key: d ? `${def.name}_${d.name}` : def.name,
        anim: def.name,
        direction: d ? d.name : null,
        layer: def.layer,
        col,
        row,
        frames: def.frames,
        fps: def.fps,
        loop: def.loop,
        description: def.description,
      };
      if (def.loopFrom !== undefined) pl.loopFrom = def.loopFrom;
      if (def.layer === 'lower') {
        pl.upperOffsetY = Array.from({ length: def.frames }, (_, i) => Math.round(bobToPx(legsBob(def, i)) * K * 100) / 100);
      }
      placed.push(pl);
      col += def.frames;
    }
    // Chaque animation commence sur une nouvelle ligne : zones bien séparées.
    col = 0;
    row++;
  }
  return { placed, rows: row };
}

export function renderSheet(pal: Palette): string {
  const { placed, rows } = layout();
  const sheet = document.createElement('canvas');
  sheet.width = COLS * OUT;
  sheet.height = rows * OUT;
  const sg = sheet.getContext('2d')!;
  sg.imageSmoothingEnabled = true;
  sg.imageSmoothingQuality = 'high';
  const cell = document.createElement('canvas');
  cell.width = cell.height = CELL;
  const cg = cell.getContext('2d')!;
  for (const pl of placed) {
    const def = ANIMS.find((a) => a.name === pl.anim)!;
    const dir = def.dirs?.find((d) => d.name === pl.direction);
    for (let i = 0; i < def.frames; i++) {
      const pose = def.pose(dir ? dir.a : 0, i, def.frames);
      renderPose(cg, pose, pal);
      sg.drawImage(cell, (pl.col + i) * OUT, pl.row * OUT, OUT, OUT);
    }
  }
  return sheet.toDataURL('image/png');
}

export function metadata(): unknown {
  const { placed, rows } = layout();
  const animations: Record<string, unknown> = {};
  for (const p of placed) {
    animations[p.key] = {
      ...p,
      x: p.col * OUT,
      y: p.row * OUT,
      rects: Array.from({ length: p.frames }, (_, i) => [(p.col + i) * OUT, p.row * OUT, OUT, OUT]),
    };
  }
  return {
    character: 'commando',
    version: 1,
    frameWidth: OUT,
    frameHeight: OUT,
    columns: COLS,
    rows,
    width: COLS * OUT,
    height: rows * OUT,
    anchor: { x: OUT / 2, y: OUT / 2, note: 'Centre du corps du personnage ; à placer sur la position du joueur.' },
    sheets: Object.fromEntries(PALETTES.map((p) => [p.name, `commando_${p.name}.png`])),
    effects: Object.fromEntries(PALETTES.map((p) => [p.name, `commando_${p.name}_effets.png`])),
    directions: ['down', 'down_left', 'left', 'up_left', 'up', 'up_right', 'right', 'down_right'],
    layering:
      "Pour se déplacer dans une direction en tirant dans une autre : dessiner legs_<anim>_<dirDéplacement>, puis torso_<anim>_<dirTir> au même point, décalé verticalement de upperOffsetY[image des jambes].",
    animations,
  };
}

// ───────────────────────────── Effets (fichier complémentaire) ─────────────────────────────

interface FxDef {
  name: string;
  frames: number;
  fps: number;
  loop: boolean;
  description: string;
  draw: (g: CanvasRenderingContext2D, t: number, i: number, pal: Palette) => void;
}

const C = OUT / 2;
const TAU = Math.PI * 2;

export const FX: FxDef[] = [
  {
    name: 'muzzle_flash', frames: 6, fps: 24, loop: false,
    description: 'Éclair de bouche, orienté vers la droite (faire pivoter selon le tir)',
    draw: (g, t) => drawFlash(g, C - 14, C, 1, 0, 16 * (1 - t * 0.85)),
  },
  {
    name: 'projectile', frames: 4, fps: 16, loop: true,
    description: 'Balle d’énergie, orientée vers la droite',
    draw: (g, _t, i, pal) => {
      const w = 1 + (i % 2) * 0.12;
      const grad = g.createLinearGradient(C - 26, C, C + 10, C);
      grad.addColorStop(0, rgba(pal.armor, 0));
      grad.addColorStop(0.6, rgba(pal.armor, 0.85));
      grad.addColorStop(1, rgba(pal.armorLight, 1));
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(C - 26, C);
      g.quadraticCurveTo(C - 4, C - 7 * w, C + 8, C - 5 * w);
      g.arc(C + 8, C, 5 * w, -Math.PI / 2, Math.PI / 2);
      g.quadraticCurveTo(C - 4, C + 7 * w, C - 26, C);
      g.fill();
      g.shadowColor = pal.armorLight;
      g.shadowBlur = 8;
      g.fillStyle = '#fff';
      g.beginPath();
      g.ellipse(C + 7, C, 4.5 * w, 3 * w, 0, 0, TAU);
      g.fill();
      g.shadowBlur = 0;
    },
  },
  {
    name: 'super_projectile', frames: 4, fps: 16, loop: true,
    description: 'Projectile du super (plus gros, traînée), orienté vers la droite',
    draw: (g, _t, i, pal) => {
      g.shadowColor = pal.armorLight;
      g.shadowBlur = 12;
      for (let k = 0; k < 4; k++) {
        g.fillStyle = rgba(pal.armorLight, 0.25 + k * 0.15);
        g.beginPath();
        g.arc(C - 24 + k * 9 + (i % 2), C + Math.sin(i + k) * 1.5, 3 + k * 1.6, 0, TAU);
        g.fill();
      }
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(C + 9, C, 6 + (i % 2), 0, TAU);
      g.fill();
      g.shadowBlur = 0;
    },
  },
  {
    name: 'hit_spark', frames: 6, fps: 24, loop: false,
    description: 'Étincelles d’impact sur un personnage ou un mur',
    draw: (g, t) => {
      const r = 6 + t * 26;
      g.globalAlpha = 1 - t;
      g.strokeStyle = '#fff';
      g.lineWidth = 3 * (1 - t) + 0.5;
      g.beginPath();
      g.arc(C, C, r * 0.7, 0, TAU);
      g.stroke();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + 0.3;
        g.strokeStyle = k % 2 ? '#ffd24a' : '#ffffff';
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(C + Math.cos(a) * r * 0.5, C + Math.sin(a) * r * 0.5);
        g.lineTo(C + Math.cos(a) * r, C + Math.sin(a) * r);
        g.stroke();
      }
      g.globalAlpha = 1;
    },
  },
  {
    name: 'shield', frames: 8, fps: 12, loop: true,
    description: "Bulle d'invulnérabilité, à superposer au personnage",
    draw: (g, t, _i, pal) => {
      const pulse = 0.5 + 0.5 * Math.sin(t * TAU);
      const grad = g.createRadialGradient(C, C, 24, C, C, 42);
      grad.addColorStop(0, rgba(pal.armorLight, 0));
      grad.addColorStop(0.8, rgba(pal.armorLight, 0.18 + 0.12 * pulse));
      grad.addColorStop(1, rgba(pal.armorLight, 0));
      g.fillStyle = grad;
      g.beginPath();
      g.arc(C, C, 42, 0, TAU);
      g.fill();
      g.strokeStyle = rgba(pal.armorLight, 0.55 + 0.35 * pulse);
      g.lineWidth = 2;
      g.beginPath();
      g.arc(C, C, 38, 0, TAU);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(C, C, 38, t * TAU, t * TAU + 0.6);
      g.stroke();
    },
  },
  {
    name: 'respawn_beam', frames: 10, fps: 16, loop: false,
    description: 'Colonne de lumière de réapparition (à jouer avec respawn_down)',
    draw: (g, t, _i, pal) => {
      const w = 26 * Math.sin(Math.min(1, t * 1.2) * Math.PI);
      const grad = g.createLinearGradient(C - w, 0, C + w, 0);
      grad.addColorStop(0, rgba(pal.armorLight, 0));
      grad.addColorStop(0.5, rgba('#ffffff', 0.85));
      grad.addColorStop(1, rgba(pal.armorLight, 0));
      g.fillStyle = grad;
      g.fillRect(C - w, 0, w * 2, C + 22);
      g.strokeStyle = rgba(pal.armorLight, 1 - t);
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(C, C + 22, 14 + t * 26, (14 + t * 26) * 0.45, 0, 0, TAU);
      g.stroke();
    },
  },
  {
    name: 'super_aura', frames: 8, fps: 12, loop: true,
    description: 'Halo du super prêt, à superposer au personnage',
    draw: (g, t, _i, pal) => {
      for (let k = 0; k < 3; k++) {
        const u = (t + k / 3) % 1;
        g.strokeStyle = rgba(pal.armorLight, 0.8 * (1 - u));
        g.lineWidth = 3;
        g.beginPath();
        g.arc(C, C, 18 + u * 26, 0, TAU);
        g.stroke();
      }
    },
  },
  {
    name: 'smoke', frames: 8, fps: 12, loop: false,
    description: 'Fumée (canon, explosion)',
    draw: (g, t) => {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        const r = 4 + t * 20;
        g.fillStyle = `rgba(190,196,214,${0.7 * (1 - t)})`;
        g.beginPath();
        g.arc(C + Math.cos(a) * r * 0.8, C + Math.sin(a) * r * 0.6 - t * 10, 7 + t * 9, 0, TAU);
        g.fill();
      }
    },
  },
  {
    name: 'explosion', frames: 8, fps: 18, loop: false,
    description: 'Explosion (élimination, baril)',
    draw: (g, t) => {
      const r = 8 + ease3(t) * 36;
      const grad = g.createRadialGradient(C, C, 0, C, C, r);
      grad.addColorStop(0, `rgba(255,255,230,${1 - t})`);
      grad.addColorStop(0.4, `rgba(255,190,60,${1 - t})`);
      grad.addColorStop(0.8, `rgba(240,90,30,${0.8 * (1 - t)})`);
      grad.addColorStop(1, 'rgba(120,40,20,0)');
      g.fillStyle = grad;
      g.beginPath();
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * TAU;
        const rr = r * (k % 2 ? 0.78 : 1);
        if (k === 0) g.moveTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr);
        else g.lineTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr);
      }
      g.closePath();
      g.fill();
    },
  },
];

function ease3(t: number): number {
  return 1 - (1 - t) ** 3;
}

export function fxLayout(): { name: string; row: number; frames: number; fps: number; loop: boolean; description: string }[] {
  return FX.map((f, row) => ({ name: f.name, row, frames: f.frames, fps: f.fps, loop: f.loop, description: f.description }));
}

export function renderEffects(pal: Palette): string {
  const cols = Math.max(...FX.map((f) => f.frames));
  const c = document.createElement('canvas');
  c.width = cols * OUT;
  c.height = FX.length * OUT;
  const g = c.getContext('2d')!;
  FX.forEach((f, row) => {
    for (let i = 0; i < f.frames; i++) {
      g.save();
      g.translate(i * OUT, row * OUT);
      g.beginPath();
      g.rect(0, 0, OUT, OUT);
      g.clip();
      f.draw(g, f.frames <= 1 ? 0 : f.loop ? i / f.frames : i / (f.frames - 1), i, pal);
      g.restore();
    }
  });
  return c.toDataURL('image/png');
}

export function effectsMetadata(): unknown {
  const cols = Math.max(...FX.map((f) => f.frames));
  return {
    frameWidth: OUT,
    frameHeight: OUT,
    columns: cols,
    rows: FX.length,
    anchor: { x: OUT / 2, y: OUT / 2 },
    animations: Object.fromEntries(
      fxLayout().map((f) => [f.name, { ...f, col: 0, x: 0, y: f.row * OUT, rects: Array.from({ length: f.frames }, (_, i) => [i * OUT, f.row * OUT, OUT, OUT]) }]),
    ),
  };
}

export function generateAll(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pal of PALETTES) {
    out[`commando_${pal.name}.png`] = renderSheet(pal);
    out[`commando_${pal.name}_effets.png`] = renderEffects(pal);
  }
  out['meta.json'] = JSON.stringify({ sheet: metadata(), effects: effectsMetadata() });
  return out;
}
