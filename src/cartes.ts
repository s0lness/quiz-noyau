import { fsrs, generatorParameters, createEmptyCard, Rating, State, type Card, type Grade } from "ts-fsrs";
import type { Io } from "./io";

export const MASTERED_DAYS = 21;
export const SOLID_DAYS = 7;
export const BUCKETS = ["maîtrisé", "solide", "à revoir", "en apprentissage", "jamais vu"] as const;
export const GRADES: Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];

export interface SCard {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: State;
  last_review?: string;
}
/** `intro`: jour local de la première révision. `del`: pierre tombale d'une remise à zéro. */
export interface Rec { c?: SCard; intro?: string; del?: 1; ts: number }
export type RecState = Omit<Rec, "ts">;
export interface Wire { key: string; state: RecState; ts: number }
export interface Seen { id: string; stability: number; reps: number; lapses: number }
export interface Counts { due: number; fresh: number }

const F = fsrs(generatorParameters({ enable_fuzz: true }));

export const cardKey = (carte: string, mode: string, id: string): string => `${carte}:${mode}:${id}`;

export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fmtInterval(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.round(ms / 3_600_000);
  if (h < 24) return `${h} h`;
  const d = Math.round(ms / 86_400_000);
  if (d < 31) return `${d} j`;
  if (d < 365) return `${Math.round(d / 30.4)} mois`;
  const y = Math.round(d / 36.5) / 10;
  return `${String(y).replace(".", ",")} an${y >= 2 ? "s" : ""}`;
}

function hydrate(s: SCard): Card {
  return { ...s, due: new Date(s.due), last_review: s.last_review ? new Date(s.last_review) : undefined };
}
function serialize(c: Card): SCard {
  return {
    due: c.due.toISOString(), stability: c.stability, difficulty: c.difficulty, elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days, learning_steps: c.learning_steps, reps: c.reps, lapses: c.lapses,
    state: c.state, last_review: c.last_review?.toISOString(),
  };
}

/** Due à son heure, jamais en avance. */
export const isDue = (c: SCard, now: number): boolean => Date.parse(c.due) <= now;

export const retrievability = (c: SCard, now: number): number => F.get_retrievability(hydrate(c), new Date(now), false);

export interface ReglagesCartes {
  /** préfixe des clés de stockage: `<prefixe>:fsrs`, `<prefixe>:fsrs:dirty` */
  prefixe: string;
  io: Io;
  /** une bonne réponse plus lente est notée Hard, plus rapide que `rapideMs` Easy */
  lentMs: number;
  rapideMs: number;
}

export function creerCartes({ prefixe, io, lentMs, rapideMs }: ReglagesCartes) {
  const KEY = `${prefixe}:fsrs`;
  const DIRTY = `${prefixe}:fsrs:dirty`;
  const load = <T>(k: string, d: T): T => {
    try { const raw = io.lire(k); return raw ? (JSON.parse(raw) as T) : d; } catch { return d; }
  };
  let recs: Record<string, Rec> = load(KEY, {});
  let dirty = new Set<string>(load<string[]>(DIRTY, []));
  const save = (): void => io.ecrire([KEY, JSON.stringify(recs)], [DIRTY, JSON.stringify([...dirty])]);

  function live(key: string): SCard | null {
    const r = recs[key];
    return r && !r.del && r.c ? r.c : null;
  }

  function gradeFor(ok: boolean, ms: number): Grade {
    if (!ok) return Rating.Again;
    if (ms > lentMs) return Rating.Hard;
    if (ms < rapideMs) return Rating.Easy;
    return Rating.Good;
  }

  /** Pour une note choisie (fiches); passer le même `now` que previewIntervals pour tenir l'intervalle montré. */
  function rateGrade(key: string, g: Grade, now = new Date()): Grade {
    const prev = live(key);
    const next = F.next(prev ? hydrate(prev) : createEmptyCard(now), now, g).card;
    const intro = prev ? (recs[key]?.intro ?? today(now)) : today(now);
    recs[key] = { c: serialize(next), intro, ts: Date.now() };
    dirty.add(key);
    save();
    return g;
  }

  const rate = (key: string, ok: boolean, ms: number, now = new Date()): Grade => rateGrade(key, gradeFor(ok, ms), now);

  function previewIntervals(key: string, now = new Date()): Record<number, number> {
    const prev = live(key);
    const log = F.repeat(prev ? hydrate(prev) : createEmptyCard(now), now);
    const out: Record<number, number> = {};
    for (const g of GRADES) out[g] = log[g].card.due.getTime() - now.getTime();
    return out;
  }

  function counts(carte: string, mode: string, ids: string[]): Counts {
    const now = Date.now();
    let due = 0, fresh = 0;
    for (const id of ids) {
      const c = live(cardKey(carte, mode, id));
      if (!c) fresh++;
      else if (isDue(c, now)) due++;
    }
    return { due, fresh };
  }

  function nextDue(carte: string, mode: string, ids: string[]): Date | null {
    let min = Infinity;
    for (const id of ids) {
      const c = live(cardKey(carte, mode, id));
      if (c) min = Math.min(min, Date.parse(c.due));
    }
    return Number.isFinite(min) ? new Date(min) : null;
  }

  const mastered = (carte: string, mode: string, ids: string[]): number =>
    ids.filter((id) => (live(cardKey(carte, mode, id))?.stability ?? 0) >= MASTERED_DAYS).length;

  /** Un seau par carte, le premier qui convient: jamais vu, maîtrisé (comme mastered), à revoir (comme counts), solide, en apprentissage. */
  function progress(carte: string, mode: string, ids: string[]): { buckets: number[]; seen: Seen[] } {
    const now = Date.now();
    const buckets = [0, 0, 0, 0, 0];
    const seen: Seen[] = [];
    for (const id of ids) {
      const c = live(cardKey(carte, mode, id));
      if (!c) { buckets[4]!++; continue; }
      seen.push({ id, stability: c.stability, reps: c.reps, lapses: c.lapses });
      const b = c.stability >= MASTERED_DAYS ? 0 : isDue(c, now) ? 2 : c.state === State.Review && c.stability >= SOLID_DAYS ? 1 : 3;
      buckets[b]!++;
    }
    return { buckets, seen };
  }

  /** Pierres tombales, pour que la remise à zéro atteigne les autres appareils au lieu d'être ressuscitée. */
  function resetCarte(carte: string, modes: string[], ids: string[]): void {
    const ts = Date.now();
    for (const mode of modes) for (const id of ids) {
      const k = cardKey(carte, mode, id);
      if (!recs[k]) continue;
      recs[k] = { del: 1, ts };
      dirty.add(k);
    }
    save();
  }

  const pending = (): Wire[] => [...dirty].filter((k) => recs[k]).map((k) => {
    const { ts, ...state } = recs[k]!;
    return { key: k, state, ts };
  });

  function markSent(sent: Wire[]): void {
    for (const w of sent) if (recs[w.key]?.ts === w.ts) dirty.delete(w.key);
    save();
  }

  /** CRITIQUE: fusion dans l'état local COURANT, une entrée locale au ts strictement plus récent reste. Jamais de remplacement en bloc. */
  function mergeRemote(rows: Wire[]): number {
    let changed = 0;
    for (const w of rows) {
      const local = recs[w.key];
      if (local && local.ts >= w.ts) continue;
      recs[w.key] = { ...w.state, ts: w.ts };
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

  return {
    live, gradeFor, rate, rateGrade, previewIntervals, counts, nextDue, mastered, progress, resetCarte,
    pending, markSent, mergeRemote, hasPending, wipeLocal,
  };
}

export type Cartes = ReturnType<typeof creerCartes>;
