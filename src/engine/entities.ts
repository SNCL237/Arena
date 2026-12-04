export interface Entity {
  readonly id: number;
  readonly category: string;
  x: number;
  y: number;
  /** Passe à false pour demander la suppression (effective en fin de pas). */
  alive: boolean;
}

/** Fabrique de base : `Object.assign(world.spawn('balle'), { ... })`. */
export class World<E extends Entity> {
  private nextId = 1;
  private byCat = new Map<string, E[]>();
  private pending: E[] = [];

  /** Crée l'identifiant d'une nouvelle entité. */
  newId(): number {
    return this.nextId++;
  }

  /** Ajout différé : l'entité devient visible après le prochain `sweep()`, sans casser les boucles en cours. */
  add<T extends E>(entity: T): T {
    this.pending.push(entity);
    return entity;
  }

  /** Intègre les entités ajoutées et retire les entités mortes. À appeler en fin de pas. */
  sweep(): void {
    for (const e of this.pending) {
      let list = this.byCat.get(e.category);
      if (!list) {
        list = [];
        this.byCat.set(e.category, list);
      }
      list.push(e);
    }
    this.pending.length = 0;
    for (const [cat, list] of this.byCat) {
      let w = 0;
      for (let i = 0; i < list.length; i++) {
        const e = list[i]!;
        if (e.alive) list[w++] = e;
      }
      list.length = w;
      if (w === 0) this.byCat.delete(cat);
    }
  }

  of(category: string): readonly E[] {
    return this.byCat.get(category) ?? [];
  }

  *all(): IterableIterator<E> {
    for (const list of this.byCat.values()) yield* list;
  }

  count(category?: string): number {
    if (category) return this.byCat.get(category)?.length ?? 0;
    let n = 0;
    for (const list of this.byCat.values()) n += list.length;
    return n;
  }

  clear(): void {
    this.byCat.clear();
    this.pending.length = 0;
  }
}
