import type { Io } from "./io";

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

/** crypto.randomUUID needs a secure context; a dev server seen from a phone is plain http. */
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

/** Queues `<prefix>:logq` and `<prefix>:testq`, bounded until the server has received them (the oldest fall off). */
export function createLog<L extends { id: string }>({ prefix, io }: { prefix: string; io: Io }) {
  const LQ = `${prefix}:logq`;
  const TQ = `${prefix}:testq`;
  const load = <T>(k: string): T[] => {
    try { const v: unknown = JSON.parse(io.read(k) ?? "[]"); return Array.isArray(v) ? (v as T[]) : []; } catch { return []; }
  };
  const store = (k: string, v: unknown[]): void => io.write([k, JSON.stringify(v)]);
  /** When each row of this page entered the queue (the Undo window); after a reload, none. */
  const enqueuedAt = new Map<string, number>();

  /** Adds a row with a fresh id and its time (`ts`), returns the id. */
  function logAnswer(r: Omit<L, "id" | "ts">): string {
    const id = uuid();
    add({ id, ts: new Date().toISOString(), ...r } as unknown as L);
    return id;
  }

  /** Adds a row as is (its id given). */
  function add(l: L): void {
    const q = load<L>(LQ);
    q.push(l);
    enqueuedAt.set(l.id, Date.now());
    store(LQ, q.slice(-LOG_MAX));
  }

  /** Removes a row still queued (Undo); false if it already left. */
  function remove(id: string): boolean {
    const q = load<L>(LQ), rest = q.filter((x) => x.id !== id);
    if (rest.length === q.length) return false;
    store(LQ, rest);
    enqueuedAt.delete(id);
    return true;
  }

  function logTest(t: TestRow): void {
    const q = load<TestRow>(TQ);
    q.push(t);
    store(TQ, q.slice(-TESTS_MAX));
  }

  const localRows = (keep: (l: L) => boolean): L[] => load<L>(LQ).filter(keep);

  /** The rows to send: at most `max`, without those queued less than `delayMs` ago. */
  function queued(max: number, delayMs = 0): { rows: L[]; tests: TestRow[] } {
    const cutoff = Date.now() - delayMs, q = load<L>(LQ);
    const rows = delayMs ? q.filter((l) => (enqueuedAt.get(l.id) ?? 0) <= cutoff) : q;
    return { rows: rows.slice(0, max), tests: load<TestRow>(TQ).slice(0, 50) };
  }

  /** By id: the queue may have grown during the request. */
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

  return { logAnswer, add, remove, logTest, localRows, queued, dropFlushed, queueSize, clearQueues, load, store };
}

export type Log = Pick<ReturnType<typeof createLog>, "queued" | "dropFlushed" | "queueSize" | "clearQueues">;
