import type { Io } from "./io";

export interface LigneBase { id: string; ts: string; carte: string; mode: string; ok: 0 | 1 }
export interface TestRow {
  id: string;
  ts_start: string;
  ts_end: string;
  carte: string;
  mode: string;
  n: number;
  answered: number;
  correct: number;
}

/** crypto.randomUUID demande un contexte sûr; un serveur de dev vu du téléphone est en http simple. */
export function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const LOG_MAX = 5000;
export const TESTS_MAX = 500;

/** Files `<prefixe>:logq` et `<prefixe>:testq`, bornées tant que le serveur ne les a pas reçues (les plus anciennes tombent). */
export function creerJournal<L extends LigneBase>({ prefixe, io }: { prefixe: string; io: Io }) {
  const LQ = `${prefixe}:logq`;
  const TQ = `${prefixe}:testq`;
  const load = <T>(k: string): T[] => {
    try { const v: unknown = JSON.parse(io.lire(k) ?? "[]"); return Array.isArray(v) ? (v as T[]) : []; } catch { return []; }
  };
  const store = (k: string, v: unknown[]): void => io.ecrire([k, JSON.stringify(v)]);

  function logAnswer(r: Omit<L, "id" | "ts">): void {
    const q = load<L>(LQ);
    q.push({ id: uuid(), ts: new Date().toISOString(), ...r } as L);
    store(LQ, q.slice(-LOG_MAX));
  }

  function logTest(t: TestRow): void {
    const q = load<TestRow>(TQ);
    q.push(t);
    store(TQ, q.slice(-TESTS_MAX));
  }

  const localRows = (carte: string, mode: string): L[] => load<L>(LQ).filter((r) => r.carte === carte && r.mode === mode);

  const queued = (max: number): { rows: L[]; tests: TestRow[] } => ({ rows: load<L>(LQ).slice(0, max), tests: load<TestRow>(TQ).slice(0, 50) });

  /** Par id: la file a pu grandir pendant la requête. */
  function dropFlushed(rowIds: string[], testIds: string[]): void {
    const r = new Set(rowIds), t = new Set(testIds);
    store(LQ, load<L>(LQ).filter((x) => !r.has(x.id)));
    store(TQ, load<TestRow>(TQ).filter((x) => !t.has(x.id)));
  }

  const queueSize = (): number => load(LQ).length + load(TQ).length;

  function clearQueues(): void {
    store(LQ, []);
    store(TQ, []);
  }

  return { logAnswer, logTest, localRows, queued, dropFlushed, queueSize, clearQueues, load, store };
}

export type Journal = Pick<ReturnType<typeof creerJournal>, "queued" | "dropFlushed" | "queueSize" | "clearQueues">;
