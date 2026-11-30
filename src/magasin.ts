import type { Io } from "./io";

/** Une entrée datée par le client; `del`: pierre tombale, pour qu'un effacement atteigne les autres appareils. */
export interface Entree { ts: number; del?: 1 }
export interface Wire<R extends Entree = Entree> { key: string; state: Omit<R, "ts">; ts: number }

export interface ReglagesMagasin {
  /** clé de stockage des entrées; les clés sales sous `<cle>:dirty` */
  cle: string;
  io: Io;
  /** les clés que ce magasin synchronise (`flag:`); sans préfixe, il prend tout ce qu'aucun autre ne prend */
  prefixeCle?: string;
}

/** Un magasin clé → entrée, le ts le plus récent gagne partout. Synchronisé par src/synchro.ts. */
export function creerMagasin<R extends Entree>({ cle, io, prefixeCle }: ReglagesMagasin) {
  const DIRTY = `${cle}:dirty`;
  const load = <T>(k: string, d: T): T => {
    try { const raw = io.lire(k); return raw ? (JSON.parse(raw) as T) : d; } catch { return d; }
  };
  let recs: Record<string, R> = load(cle, {});
  let dirty = new Set<string>(load<string[]>(DIRTY, []));
  const save = (): void => io.ecrire([cle, JSON.stringify(recs)], [DIRTY, JSON.stringify([...dirty])]);

  const get = (key: string): R | undefined => recs[key];
  /** Toutes les entrées, pierres tombales comprises, sans copie: à lire, jamais à modifier. */
  const entrees = (): readonly (readonly [string, Readonly<R>])[] => Object.entries(recs);

  function set(key: string, r: R): void {
    recs[key] = r;
    dirty.add(key);
    save();
  }

  /** Plusieurs écritures, un seul enregistrement. */
  function setMany(rs: [string, R][]): void {
    for (const [k, r] of rs) { recs[k] = r; dirty.add(k); }
    save();
  }

  const instantane = (key: string): R | undefined => (recs[key] ? structuredClone(recs[key]) : undefined);

  /** Remet l'entrée d'avant un geste (Undo) avec un ts neuf; « jamais vue » devient une pierre tombale. */
  function restaurer(key: string, avant: R | undefined): void {
    set(key, avant ? { ...avant, ts: Date.now() } : ({ del: 1, ts: Date.now() } as R));
  }

  const pending = (): Wire<R>[] => [...dirty].filter((k) => recs[k]).map((k) => {
    const { ts, ...state } = recs[k]!;
    return { key: k, state, ts };
  });

  /** Après un envoi: oublie les clés sales dont le ts local n'a pas bougé depuis. */
  function markSent(sent: Wire[]): void {
    for (const w of sent) if (recs[w.key]?.ts === w.ts) dirty.delete(w.key);
    save();
  }

  /** CRITIQUE: fusion dans l'état local COURANT, une entrée locale au ts strictement plus récent reste. Jamais de remplacement en bloc. */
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

  return { prefixeCle, get, entrees, set, setMany, instantane, restaurer, pending, markSent, mergeRemote, hasPending, wipeLocal };
}

/** Ce que la synchro demande à un magasin. */
export interface MagasinSync {
  prefixeCle?: string;
  pending(): Wire[];
  markSent(sent: Wire[]): void;
  mergeRemote(rows: Wire[]): number;
  hasPending(): boolean;
  wipeLocal(): void;
}
