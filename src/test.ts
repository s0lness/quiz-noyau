// Mode Test: tirage uniforme sans fin, sans remise jusqu'à ce que le sac soit vide, puis un nouveau mélange
// (jamais le même item deux fois de suite à la jointure). Aucun effet sur FSRS.
import { uuid, type TestRow } from "./journal";

export interface TestRun<M extends string = string, A extends { ok: boolean; ms: number } = { ok: boolean; ms: number }> {
  id: string;
  carte: string;
  mode: M;
  start: string;
  ids: string[];
  bag: string[];
  last: string | null;
  answers: A[];
  end?: string;
}

function shuffled(ids: string[]): string[] {
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function startTest<M extends string, A extends { ok: boolean; ms: number }>(carte: string, mode: M, ids: string[]): TestRun<M, A> {
  return { id: uuid(), carte, mode, start: new Date().toISOString(), ids, bag: [], last: null, answers: [] };
}

export function drawTest(t: { ids: string[]; bag: string[]; last: string | null }): string {
  if (!t.bag.length) {
    t.bag = shuffled(t.ids);
    const n = t.bag.length;
    // le sac se dépile par la fin: l'item précédent est tenu loin de cette fin
    if (n > 1 && t.bag[n - 1] === t.last) [t.bag[0], t.bag[n - 1]] = [t.bag[n - 1]!, t.bag[0]!];
  }
  t.last = t.bag.pop()!;
  return t.last;
}

/** Le filtre a changé pendant le test: il continue sur le nouvel ensemble, sac refait. */
export function refiltrerTest(t: { ids: string[]; bag: string[] }, ids: string[]): void {
  t.ids = ids;
  t.bag = [];
}

export function testScore(t: { answers: readonly { ok: boolean }[] }): { ok: number; n: number; pct: number } {
  const n = t.answers.length, ok = t.answers.filter((a) => a.ok).length;
  return { ok, n, pct: n ? Math.round((100 * ok) / n) : 0 };
}

/** Pose la fin; un test sans réponse ne s'enregistre pas (renvoie faux). */
export function endTest(t: TestRun<string, { ok: boolean; ms: number }>, logTest: (r: TestRow) => void): boolean {
  const { ok, n } = testScore(t);
  t.end = new Date().toISOString();
  if (!n) return false;
  logTest({ id: t.id, ts_start: t.start, ts_end: t.end, carte: t.carte, mode: t.mode, n, answered: n, correct: ok });
  return true;
}

export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

export const fmtSec = (ms: number): string => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

export function fmtDur(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}
