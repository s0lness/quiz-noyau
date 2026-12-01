import { expect, test } from "bun:test";
import { Rating } from "ts-fsrs";
import type { Io } from "../src/io";
import { createStore, type Entry } from "../src/store";
import { createLog } from "../src/log";
import { createCards } from "../src/cards";

function memory(): Io & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return {
    m,
    read: (k) => m.get(k) ?? null,
    write: (...ps) => { for (const [k, v] of ps) if (v === null) m.delete(k); else m.set(k, v); },
    request: () => Promise.reject(new Error("no network")),
  };
}

interface Flag extends Entry { v?: string }

test("restore puts back the previous entry with a fresh ts, and a tombstone for never seen", () => {
  const io = memory(), m = createStore<Flag>({ storageKey: "t:flags", io });
  m.set("a", { v: "one", ts: 1 });
  const before = m.snapshot("a");
  m.set("a", { v: "two", ts: 2 });
  m.restore("a", before);
  expect(m.get("a")!.v).toBe("one");
  expect(m.get("a")!.ts).toBeGreaterThan(2);
  m.restore("b", undefined);
  expect(m.get("b")!.del).toBe(1);
  expect(m.pending().map((w) => w.key).sort()).toEqual(["a", "b"]);
  expect(m.entries().map(([k]) => k).sort()).toEqual(["a", "b"]);
});

test("mergeRemote keeps the local entry with a strictly newer or equal ts", () => {
  const m = createStore<Flag>({ storageKey: "t:f", io: memory() });
  m.set("a", { v: "local", ts: 10 });
  expect(m.mergeRemote([{ key: "a", state: { v: "old" }, ts: 9 }, { key: "a", state: { v: "equal" }, ts: 10 }])).toBe(0);
  expect(m.mergeRemote([{ key: "a", state: { v: "new" }, ts: 11 }])).toBe(1);
  expect(m.get("a")!.v).toBe("new");
});

test("remove drops a row still queued, false afterwards; the delay holds recent rows back", () => {
  const l = createLog<{ id: string; grade: number }>({ prefix: "t", io: memory() });
  l.add({ id: "x", grade: 3 });
  expect(l.queued(10, 60_000).rows).toEqual([]);
  expect(l.queued(10).rows.map((r) => r.id)).toEqual(["x"]);
  expect(l.remove("x")).toBe(true);
  expect(l.remove("x")).toBe(false);
  expect(l.queueSize()).toBe(0);
});

test("FSRS parameters are read again at every rating", () => {
  let retention = 0.9;
  const c = createCards({ prefix: "t", io: memory(), slowMs: 8000, fastMs: 2500, params: () => ({ retention }) });
  const now = new Date("2026-01-01T00:00:00Z");
  c.rateGrade("k1", Rating.Good, now);
  c.rateGrade("k1", Rating.Good, new Date(now.getTime() + 86_400_000));
  const a = c.previewIntervals("k1", new Date(now.getTime() + 2 * 86_400_000))[Rating.Good]!;
  retention = 0.97;
  const b = c.previewIntervals("k1", new Date(now.getTime() + 2 * 86_400_000))[Rating.Good]!;
  expect(b).toBeLessThan(a);
});
