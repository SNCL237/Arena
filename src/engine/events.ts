/**
 * Bus d'événements typé : les modules communiquent sans se connaître.
 * Exemple : `bus.on('hit', e => ...)` ; `bus.emit('hit', { ... })`.
 */
export class EventBus<M extends Record<string, unknown>> {
  private handlers = new Map<keyof M, Set<(payload: never) => void>>();

  on<K extends keyof M>(type: K, handler: (payload: M[K]) => void): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler as (payload: never) => void);
    return () => this.off(type, handler);
  }

  off<K extends keyof M>(type: K, handler: (payload: M[K]) => void): void {
    this.handlers.get(type)?.delete(handler as (payload: never) => void);
  }

  emit<K extends keyof M>(type: K, payload: M[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const h of [...set]) (h as (p: M[K]) => void)(payload);
  }

  clear(): void {
    this.handlers.clear();
  }
}
