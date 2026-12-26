"use client";

import { useSyncExternalStore } from "react";

/**
 * Tiny persisted external store (localStorage) built on useSyncExternalStore.
 * Server render & hydration use `initial`; the client then switches to the
 * persisted snapshot without setState-in-effect patterns.
 */
export interface PersistedStore<T> {
  get: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  subscribe: (listener: () => void) => () => void;
  useStore: <S>(selector: (state: T) => S) => S;
  getServerSnapshot: () => T;
}

export function createPersistedStore<T extends object>(
  key: string,
  initial: T,
  options: { hydratedKey?: keyof T } = {},
): PersistedStore<T> {
  let state: T | null = null;
  const listeners = new Set<() => void>();

  const read = (): T => {
    if (state) return state;
    let loaded: Partial<T> = {};
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) loaded = JSON.parse(raw) as Partial<T>;
    } catch {
      loaded = {};
    }
    state = { ...initial, ...loaded };
    if (options.hydratedKey) {
      state = { ...state, [options.hydratedKey]: true };
    }
    return state;
  };

  const get = () => (typeof window === "undefined" ? initial : read());

  const set: PersistedStore<T>["set"] = (next) => {
    const prev = get();
    const value = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
    state = value;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage may be unavailable (private mode) */
    }
    listeners.forEach((l) => l());
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) {
        state = null;
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  };

  const getServerSnapshot = () => initial;

  function useStore<S>(selector: (s: T) => S): S {
    // Subscribe to the cached store object itself so selectors returning new
    // arrays/objects (e.g. .filter) never trip useSyncExternalStore's snapshot check.
    const snapshot = useSyncExternalStore(subscribe, get, getServerSnapshot);
    return selector(snapshot);
  }

  return { get, set, subscribe, useStore, getServerSnapshot };
}
