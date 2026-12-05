// A tiny observable value: what services keep their state in and hooks read with
// useSyncExternalStore. Domain-free; does not persist anything.

export type Listener = () => void;

/** Holds one immutable value and tells subscribers when it is replaced. */
export class Store<T> {
  private value: T;
  private readonly listeners = new Set<Listener>();

  constructor(initial: T) {
    this.value = initial;
  }

  /** The current value. Stable between changes, as useSyncExternalStore requires. */
  readonly get = (): T => this.value;

  /** Calls `listener` after every change; returns the unsubscribe function. */
  readonly subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Replaces the value and notifies subscribers. */
  set(next: T): void {
    if (Object.is(next, this.value)) return;
    this.value = next;
    this.listeners.forEach((listener) => listener());
  }

  /** Shallow-merges `changes` into an object value. */
  update(changes: Partial<T>): void {
    this.set({ ...this.value, ...changes });
  }
}
