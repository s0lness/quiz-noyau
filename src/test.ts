// Test mode: endless uniform draw, without replacement until the bag is empty, then a new shuffle
// (never the same item twice in a row at the seam). No effect on FSRS.
import { uuid, type TestRow } from "./log";

export interface TestRun<M extends string = string, A extends { ok: boolean; ms: number } = { ok: boolean; ms: number }> {
  id: string;
  deck: string;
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

export function startTest<M extends string, A extends { ok: boolean; ms: number }>(deck: string, mode: M, ids: string[]): TestRun<M, A> {
  return { id: uuid(), deck, mode, start: new Date().toISOString(), ids, bag: [], last: null, answers: [] };
}

export function drawTest(t: { ids: string[]; bag: string[]; last: string | null }): string {
  if (!t.bag.length) {
    t.bag = shuffled(t.ids);
    const n = t.bag.length;
    // the bag pops from the end: the previous item is kept away from that end
    if (n > 1 && t.bag[n - 1] === t.last) [t.bag[0], t.bag[n - 1]] = [t.bag[n - 1]!, t.bag[0]!];
  }
  t.last = t.bag.pop()!;
  return t.last;
}

/** The filter changed during the test: it goes on over the new set, bag rebuilt. */
export function refilterTest(t: { ids: string[]; bag: string[] }, ids: string[]): void {
  t.ids = ids;
  t.bag = [];
}

export function testScore(t: { answers: readonly { ok: boolean }[] }): { ok: number; n: number; pct: number } {
  const n = t.answers.length, ok = t.answers.filter((a) => a.ok).length;
  return { ok, n, pct: n ? Math.round((100 * ok) / n) : 0 };
}

/** Sets the end; a test without answers is not recorded (returns false). */
export function endTest(t: TestRun<string, { ok: boolean; ms: number }>, logTest: (r: TestRow) => void): boolean {
  const { ok, n } = testScore(t);
  t.end = new Date().toISOString();
  if (!n) return false;
  logTest({ id: t.id, ts_start: t.start, ts_end: t.end, carte: t.deck, mode: t.mode, n, answered: n, correct: ok });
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
