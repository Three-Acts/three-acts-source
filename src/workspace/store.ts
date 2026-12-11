import { useMemo, useSyncExternalStore } from "react";

/**
 * A minimal external store. The workspace keeps its state here rather than in
 * React state so that (a) async actions always read the current value
 * synchronously — no stale closures, no ref mirroring — and (b) components
 * subscribe to just the slice they render through `useStoreSelector`, so a
 * keystroke in one field does not re-render the record list or the top bar.
 */
export type Store<S> = {
  get: () => S;
  set: (next: S | ((current: S) => S)) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createStore<S>(initial: S): Store<S> {
  let state = initial;
  const listeners = new Set<() => void>();

  return {
    get: () => state,
    set(next) {
      const resolved = typeof next === "function" ? (next as (current: S) => S)(state) : next;
      if (Object.is(resolved, state)) return;
      state = resolved;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

/**
 * Subscribes to `selector(state)`. Re-renders only when the selected value
 * changes by `isEqual` (default `Object.is`), so selectors should return
 * stored references, primitives, or memoized derivations.
 */
export function useStoreSelector<S, T>(store: Store<S>, selector: (state: S) => T, isEqual: (a: T, b: T) => boolean = Object.is): T {
  const getSnapshot = useMemo(() => createSnapshotGetter(store, selector, isEqual), [isEqual, selector, store]);
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}

/** A snapshot reader that returns the previous value while it is still equal (keeps references stable). */
function createSnapshotGetter<S, T>(store: Store<S>, selector: (state: S) => T, isEqual: (a: T, b: T) => boolean): () => T {
  let memo: { state: S; value: T } | null = null;

  return () => {
    const state = store.get();
    if (memo && memo.state === state) return memo.value;
    const value = selector(state);
    if (memo && isEqual(memo.value, value)) {
      memo = { state, value: memo.value };
      return memo.value;
    }
    memo = { state, value };
    return value;
  };
}

/** Memoizes a derivation on reference-equal inputs (a one-entry `createSelector`). */
export function memoizeOne<A extends readonly unknown[], R>(compute: (...args: A) => R): (...args: A) => R {
  let last: { args: A; result: R } | null = null;

  return (...args: A) => {
    if (last && last.args.length === args.length && last.args.every((value, index) => Object.is(value, args[index]))) {
      return last.result;
    }
    const result = compute(...args);
    last = { args, result };
    return result;
  };
}
