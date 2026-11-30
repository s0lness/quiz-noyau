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
export function creerJournal<L extends { id: string }>({ prefixe, io }: { prefixe: string; io: Io }) {
  const LQ = `${prefixe}:logq`;
  const TQ = `${prefixe}:testq`;
  const load = <T>(k: string): T[] => {
    try { const v: unknown = JSON.parse(io.lire(k) ?? "[]"); return Array.isArray(v) ? (v as T[]) : []; } catch { return []; }
  };
  const store = (k: string, v: unknown[]): void => io.ecrire([k, JSON.stringify(v)]);
  /** L'heure d'entrée en file de chaque ligne de cette page (la fenêtre d'Undo); après un rechargement, aucune. */
  const entree = new Map<string, number>();

  /** Ajoute une ligne avec un id neuf et son heure (`ts`), rend l'id. */
  function logAnswer(r: Omit<L, "id" | "ts">): string {
    const id = uuid();
    ajouter({ id, ts: new Date().toISOString(), ...r } as unknown as L);
    return id;
  }

  /** Ajoute une ligne telle quelle (son id fourni). */
  function ajouter(l: L): void {
    const q = load<L>(LQ);
    q.push(l);
    entree.set(l.id, Date.now());
    store(LQ, q.slice(-LOG_MAX));
  }

  /** Retire une ligne encore en file (Undo); faux si elle est déjà partie. */
  function retirer(id: string): boolean {
    const q = load<L>(LQ), reste = q.filter((x) => x.id !== id);
    if (reste.length === q.length) return false;
    store(LQ, reste);
    entree.delete(id);
    return true;
  }

  function logTest(t: TestRow): void {
    const q = load<TestRow>(TQ);
    q.push(t);
    store(TQ, q.slice(-TESTS_MAX));
  }

  const localRows = (garde: (l: L) => boolean): L[] => load<L>(LQ).filter(garde);

  /** Les lignes à envoyer: au plus `max`, sans celles entrées en file depuis moins de `delaiMs`. */
  function queued(max: number, delaiMs = 0): { rows: L[]; tests: TestRow[] } {
    const avant = Date.now() - delaiMs, q = load<L>(LQ);
    const rows = delaiMs ? q.filter((l) => (entree.get(l.id) ?? 0) <= avant) : q;
    return { rows: rows.slice(0, max), tests: load<TestRow>(TQ).slice(0, 50) };
  }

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

  return { logAnswer, ajouter, retirer, logTest, localRows, queued, dropFlushed, queueSize, clearQueues, load, store };
}

export type Journal = Pick<ReturnType<typeof creerJournal>, "queued" | "dropFlushed" | "queueSize" | "clearQueues">;
