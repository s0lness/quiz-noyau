import type { Io } from "./io";

/** An entry timestamped by the client; `del`: tombstone, so that a deletion reaches the other devices. */
export interface Entry { ts: number; del?: 1 }
export interface Wire<R extends Entry = Entry> { key: string; state: Omit<R, "ts">; ts: number }

export interface StoreOptions {
  /** storage key of the entries; dirty keys under `<storageKey>:dirty` */
  storageKey: string;
  io: Io;
  /** the keys this store syncs (`flag:`); without a prefix, it takes everything no other store takes */
  keyPrefix?: string;
}

/** A key → entry store, the most recent ts wins everywhere. Synced by src/sync.ts. */
export function createStore<R extends Entry>({ storageKey, io, keyPrefix }: StoreOptions) {
  const DIRTY = `${storageKey}:dirty`;
  const load = <T>(k: string, d: T): T => {
    try { const raw = io.read(k); return raw ? (JSON.parse(raw) as T) : d; } catch { return d; }
  };
  let recs: Record<string, R> = load(storageKey, {});
  let dirty = new Set<string>(load<string[]>(DIRTY, []));
  const save = (): void => io.write([storageKey, JSON.stringify(recs)], [DIRTY, JSON.stringify([...dirty])]);

  const get = (key: string): R | undefined => recs[key];
  /** Every entry, tombstones included, without a copy: read it, never modify it. */
  const entries = (): readonly (readonly [string, Readonly<R>])[] => Object.entries(recs);

  function set(key: string, r: R): void {
    recs[key] = r;
    dirty.add(key);
    save();
  }

  /** Several writes, one save. */
  function setMany(rs: [string, R][]): void {
    for (const [k, r] of rs) { recs[k] = r; dirty.add(k); }
    save();
  }

  const snapshot = (key: string): R | undefined => (recs[key] ? structuredClone(recs[key]) : undefined);

  /** Puts back the entry from before a gesture (Undo) with a fresh ts; "never seen" becomes a tombstone. */
  function restore(key: string, before: R | undefined): void {
    set(key, before ? { ...before, ts: Date.now() } : ({ del: 1, ts: Date.now() } as R));
  }

  const pending = (): Wire<R>[] => [...dirty].filter((k) => recs[k]).map((k) => {
    const { ts, ...state } = recs[k]!;
    return { key: k, state, ts };
  });

  /** After a send: forgets the dirty keys whose local ts has not moved since. */
  function markSent(sent: Wire[]): void {
    for (const w of sent) if (recs[w.key]?.ts === w.ts) dirty.delete(w.key);
    save();
  }

  /** CRITICAL: merges into the CURRENT local state, a local entry with a strictly newer ts stays. Never a bulk replace. */
  function mergeRemote(rows: Wire<R>[]): number {
    let changed = 0;
    for (const w of rows) {
      const local = recs[w.key];
      if (local && local.ts >= w.ts) continue;
      recs[w.key] = { ...w.state, ts: w.ts } as R;
      dirty.delete(w.key);
      changed++;
    }
    if (changed) save();
    return changed;
  }

  const hasPending = (): boolean => dirty.size > 0;

  function wipeLocal(): void {
    recs = {};
    dirty = new Set();
    save();
  }

  return { keyPrefix, get, entries, set, setMany, snapshot, restore, pending, markSent, mergeRemote, hasPending, wipeLocal };
}

/** What the sync needs from a store. */
export interface SyncedStore {
  keyPrefix?: string;
  pending(): Wire[];
  markSent(sent: Wire[]): void;
  mergeRemote(rows: Wire[]): number;
  hasPending(): boolean;
  wipeLocal(): void;
}
