/**
 * Recherche de chemin A* sur une grille : 8 directions, sans jamais couper un coin de mur.
 * Générique : le jeu dit quelles cases sont praticables et combien coûte chacune
 * (une zone dangereuse coûte plus cher : on la contourne si un détour raisonnable existe).
 * Les tableaux sont alloués une fois : une recherche ne crée presque rien en mémoire.
 */

export interface GridCell {
  col: number;
  row: number;
}

const SQRT2 = Math.SQRT2;
const NEIGHBORS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export class GridPath {
  private open: Uint8Array;
  private costs: Float32Array;
  private g: Float32Array;
  private from: Int32Array;
  private seen: Uint32Array;
  private closed: Uint32Array;
  private gen = 0;
  private heapNode: Int32Array;
  private heapPri: Float32Array;
  private heapSize = 0;
  /** Cases examinées pendant la dernière recherche (mesure). */
  visited = 0;

  constructor(
    readonly cols: number,
    readonly rows: number,
    walkable: (col: number, row: number) => boolean,
    cost: (col: number, row: number) => number = () => 1,
  ) {
    const n = cols * rows;
    this.open = new Uint8Array(n);
    this.costs = new Float32Array(n);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        this.open[i] = walkable(col, row) ? 1 : 0;
        this.costs[i] = Math.max(1, cost(col, row));
      }
    }
    this.g = new Float32Array(n);
    this.from = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.heapNode = new Int32Array(n * 8 + 8);
    this.heapPri = new Float32Array(n * 8 + 8);
  }

  isWalkable(col: number, row: number): boolean {
    return col >= 0 && row >= 0 && col < this.cols && row < this.rows && this.open[row * this.cols + col] === 1;
  }

  costAt(col: number, row: number): number {
    return this.isWalkable(col, row) ? this.costs[row * this.cols + col]! : Infinity;
  }

  /** Case praticable la plus proche (recherche en carrés concentriques), ou null au-delà de `maxRadius`. */
  nearestWalkable(col: number, row: number, maxRadius = 8): GridCell | null {
    if (this.isWalkable(col, row)) return { col, row };
    for (let rad = 1; rad <= maxRadius; rad++) {
      let best: GridCell | null = null;
      let bestD = Infinity;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== rad) continue;
          if (!this.isWalkable(col + dc, row + dr)) continue;
          const d = dc * dc + dr * dr;
          if (d < bestD) {
            bestD = d;
            best = { col: col + dc, row: row + dr };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /**
   * Chemin de `start` à `goal` (les deux inclus), ou null si la cible est inaccessible
   * ou si la recherche dépasse `maxVisited` cases (elle ne peut donc jamais s'emballer).
   */
  find(sc: number, sr: number, gc: number, gr: number, maxVisited = this.cols * this.rows): GridCell[] | null {
    this.visited = 0;
    if (!this.isWalkable(sc, sr) || !this.isWalkable(gc, gr)) return null;
    const cols = this.cols;
    const start = sr * cols + sc;
    const goal = gr * cols + gc;
    if (start === goal) return [{ col: sc, row: sr }];
    const gen = ++this.gen;
    this.heapSize = 0;
    this.g[start] = 0;
    this.seen[start] = gen;
    this.from[start] = -1;
    this.push(start, this.h(sc, sr, gc, gr));

    while (this.heapSize > 0) {
      const cur = this.pop();
      if (this.closed[cur] === gen) continue;
      this.closed[cur] = gen;
      if (cur === goal) return this.build(goal);
      if (++this.visited > maxVisited) return null;
      const cc = cur % cols;
      const cr = (cur - cc) / cols;
      for (const [dc, dr] of NEIGHBORS) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (!this.isWalkable(nc, nr)) continue;
        const diag = dc !== 0 && dr !== 0;
        // Pas de coin coupé : en diagonale, les deux cases voisines doivent être libres.
        if (diag && (!this.isWalkable(cc + dc, cr) || !this.isWalkable(cc, cr + dr))) continue;
        const n = nr * cols + nc;
        if (this.closed[n] === gen) continue;
        const ng = this.g[cur]! + (diag ? SQRT2 : 1) * this.costs[n]!;
        if (this.seen[n] !== gen || ng < this.g[n]!) {
          this.seen[n] = gen;
          this.g[n] = ng;
          this.from[n] = cur;
          this.push(n, ng + this.h(nc, nr, gc, gr));
        }
      }
    }
    return null;
  }

  /** Distance « octile » : exacte sur une grille vide à 8 directions, donc jamais surestimée. */
  private h(c: number, r: number, gc: number, gr: number): number {
    const dx = Math.abs(c - gc);
    const dy = Math.abs(r - gr);
    return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
  }

  private build(goal: number): GridCell[] {
    const out: GridCell[] = [];
    for (let i = goal; i >= 0; i = this.from[i]!) {
      out.push({ col: i % this.cols, row: Math.floor(i / this.cols) });
    }
    return out.reverse();
  }

  // Tas binaire (priorité minimale) ; les doublons sont ignorés à la sortie (case déjà fermée).
  private push(node: number, pri: number): void {
    let i = this.heapSize++;
    const nodes = this.heapNode;
    const pris = this.heapPri;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (pris[parent]! <= pri) break;
      nodes[i] = nodes[parent]!;
      pris[i] = pris[parent]!;
      i = parent;
    }
    nodes[i] = node;
    pris[i] = pri;
  }

  private pop(): number {
    const nodes = this.heapNode;
    const pris = this.heapPri;
    const top = nodes[0]!;
    const n = --this.heapSize;
    const lastNode = nodes[n]!;
    const lastPri = pris[n]!;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      if (l >= n) break;
      const rgt = l + 1;
      const c = rgt < n && pris[rgt]! < pris[l]! ? rgt : l;
      if (pris[c]! >= lastPri) break;
      nodes[i] = nodes[c]!;
      pris[i] = pris[c]!;
      i = c;
    }
    nodes[i] = lastNode;
    pris[i] = lastPri;
    return top;
  }
}
