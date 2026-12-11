import { type Circle, type Rect, type SweepHit, pushCircleOutOfRect, sweepCircleVsRect } from './collision';

export interface TileDef {
  /** Nom libre (« mur », « eau »…) : sert au jeu, pas à la bibliothèque. */
  name: string;
  /** Bloque les déplacements. */
  solid?: boolean;
  /** Bloque les tirs (par défaut : comme `solid`). */
  blocksShots?: boolean;
}

export interface MarkerDef {
  /** Les marqueurs (points d'apparition…) sont retirés de la grille et listés par nom. */
  marker: string;
}

export type Legend = Record<string, TileDef | MarkerDef>;

const isMarker = (d: TileDef | MarkerDef): d is MarkerDef => 'marker' in d;

/**
 * Carte décrite par une grille de caractères.
 * Créer une arène revient à dessiner du texte, par exemple :
 *   '#########',
 *   '#1.....2#',
 *   '#########'
 */
export class TileMap {
  readonly cols: number;
  readonly rows: number;
  /** Indice dans `defs` pour chaque case, ou -1 pour une case vide. */
  private cells: Int16Array;
  private defs: TileDef[] = [];
  readonly markers = new Map<string, { x: number; y: number; col: number; row: number }[]>();
  private defIndexByChar = new Map<string, number>();

  constructor(
    rows: readonly string[],
    legend: Legend,
    readonly tileSize: number,
  ) {
    if (rows.length === 0) throw new Error('TileMap : carte vide');
    const width = rows[0]!.length;
    rows.forEach((row, i) => {
      if (row.length !== width) {
        throw new Error(`TileMap : la ligne ${i + 1} fait ${row.length} caractères, ${width} attendus`);
      }
    });
    this.cols = width;
    this.rows = rows.length;
    this.cells = new Int16Array(this.cols * this.rows).fill(-1);

    rows.forEach((row, ry) => {
      for (let cx = 0; cx < width; cx++) {
        const ch = row[cx]!;
        const def = legend[ch];
        if (!def) continue; // caractère inconnu = case vide
        if (isMarker(def)) {
          const list = this.markers.get(def.marker) ?? [];
          list.push({ col: cx, row: ry, x: (cx + 0.5) * tileSize, y: (ry + 0.5) * tileSize });
          this.markers.set(def.marker, list);
          continue;
        }
        let idx = this.defIndexByChar.get(ch);
        if (idx === undefined) {
          idx = this.defs.length;
          this.defs.push(def);
          this.defIndexByChar.set(ch, idx);
        }
        this.cells[ry * this.cols + cx] = idx;
      }
    });
  }

  get width(): number {
    return this.cols * this.tileSize;
  }
  get height(): number {
    return this.rows * this.tileSize;
  }

  inBounds(col: number, row: number): boolean {
    return col >= 0 && row >= 0 && col < this.cols && row < this.rows;
  }

  /** Définition de la case, ou undefined si vide ou hors carte. */
  tileAt(col: number, row: number): TileDef | undefined {
    if (!this.inBounds(col, row)) return undefined;
    const idx = this.cells[row * this.cols + col]!;
    return idx < 0 ? undefined : this.defs[idx];
  }

  /** Les cases hors carte comptent comme solides : on ne sort jamais de l'arène. */
  isSolid(col: number, row: number): boolean {
    if (!this.inBounds(col, row)) return true;
    return this.tileAt(col, row)?.solid === true;
  }

  blocksShots(col: number, row: number): boolean {
    if (!this.inBounds(col, row)) return true;
    const t = this.tileAt(col, row);
    return t !== undefined && (t.blocksShots ?? t.solid ?? false);
  }

  tileRect(col: number, row: number): Rect {
    return { x: col * this.tileSize, y: row * this.tileSize, w: this.tileSize, h: this.tileSize };
  }

  worldToTile(x: number, y: number): { col: number; row: number } {
    return { col: Math.floor(x / this.tileSize), row: Math.floor(y / this.tileSize) };
  }

  /** Parcourt toutes les cases non vides. */
  forEachTile(fn: (col: number, row: number, def: TileDef) => void): void {
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const def = this.tileAt(col, row);
        if (def) fn(col, row, def);
      }
    }
  }

  private forEachSolidNear(x0: number, y0: number, x1: number, y1: number, fn: (r: Rect) => void, shots: boolean): void {
    const s = this.tileSize;
    const c0 = Math.floor(Math.min(x0, x1) / s);
    const c1 = Math.floor(Math.max(x0, x1) / s);
    const r0 = Math.floor(Math.min(y0, y1) / s);
    const r1 = Math.floor(Math.max(y0, y1) / s);
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        if (shots ? this.blocksShots(col, row) : this.isSolid(col, row)) fn(this.tileRect(col, row));
      }
    }
  }

  /** Pousse un cercle hors des cases solides : le joueur glisse le long des obstacles. */
  resolveCircle(c: Circle): boolean {
    let hit = false;
    for (let i = 0; i < 3; i++) {
      let moved = false;
      this.forEachSolidNear(c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r, (r) => {
        if (pushCircleOutOfRect(c, r)) moved = true;
      }, false);
      if (!moved) break;
      hit = true;
    }
    return hit;
  }

  /**
   * Déplace un rectangle (dx, dy) en le faisant glisser le long des cases solides.
   * Axe par axe (pas de coincement dans les angles), par petits pas d'au plus une demi-case :
   * même un très grand déplacement ne permet pas de traverser un mur.
   */
  moveRect(rect: Rect, dx: number, dy: number): { hitX: boolean; hitY: boolean } {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (this.tileSize / 2)));
    const sx = dx / n;
    const sy = dy / n;
    let hitX = false;
    let hitY = false;
    for (let i = 0; i < n; i++) {
      if (sx !== 0) {
        rect.x += sx;
        const limit = this.solidLimit(rect, 'x', sx > 0);
        if (limit !== null) {
          rect.x = limit;
          hitX = true;
        }
      }
      if (sy !== 0) {
        rect.y += sy;
        const limit = this.solidLimit(rect, 'y', sy > 0);
        if (limit !== null) {
          rect.y = limit;
          hitY = true;
        }
      }
    }
    return { hitX, hitY };
  }

  /** Si le rectangle chevauche des cases solides, renvoie la position corrigée sur l'axe, sinon null. */
  private solidLimit(rect: Rect, axis: 'x' | 'y', positive: boolean): number | null {
    const s = this.tileSize;
    const c0 = Math.floor(rect.x / s);
    const c1 = Math.ceil((rect.x + rect.w) / s) - 1;
    const r0 = Math.floor(rect.y / s);
    const r1 = Math.ceil((rect.y + rect.h) / s) - 1;
    let limit: number | null = null;
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        if (!this.isSolid(col, row)) continue;
        const t = this.tileRect(col, row);
        const v =
          axis === 'x'
            ? positive ? t.x - rect.w : t.x + t.w
            : positive ? t.y - rect.h : t.y + t.h;
        limit = limit === null ? v : positive ? Math.min(limit, v) : Math.max(limit, v);
      }
    }
    return limit;
  }

  /** Balayage d'un projectile : première case bloquant les tirs rencontrée sur le trajet. */
  sweepShot(x0: number, y0: number, x1: number, y1: number, radius: number): SweepHit | null {
    let best: SweepHit | null = null;
    this.forEachSolidNear(x0 - radius, y0 - radius, x1 + radius, y1 + radius, (r) => {
      const h = sweepCircleVsRect(x0, y0, x1, y1, radius, r);
      if (h && (!best || h.t < best.t)) best = h;
    }, true);
    return best;
  }

  /** Ligne de tir dégagée : un projectile de rayon `radius` irait de (x0, y0) à (x1, y1) sans rien toucher. */
  shotClear(x0: number, y0: number, x1: number, y1: number, radius: number): boolean {
    return this.sweepShot(x0, y0, x1, y1, radius) === null;
  }

  /**
   * Vue rapide (sans épaisseur) : vrai si aucune case qui bloque les tirs ne coupe le segment.
   * Plus économique que `shotClear`, pour les décisions fréquentes (qui voit qui).
   */
  sightClear(x0: number, y0: number, x1: number, y1: number): boolean {
    const step = this.tileSize / 2;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.ceil(len / step));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const col = Math.floor((x0 + (x1 - x0) * t) / this.tileSize);
      const row = Math.floor((y0 + (y1 - y0) * t) / this.tileSize);
      if (this.blocksShots(col, row)) return false;
    }
    return true;
  }
}
