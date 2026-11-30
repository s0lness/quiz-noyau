import { expect, test } from "bun:test";
import { Rating } from "ts-fsrs";
import type { Io } from "../src/io";
import { creerMagasin, type Entree } from "../src/magasin";
import { creerJournal } from "../src/journal";
import { creerCartes } from "../src/cartes";

function memoire(): Io & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return {
    m,
    lire: (k) => m.get(k) ?? null,
    ecrire: (...ps) => { for (const [k, v] of ps) if (v === null) m.delete(k); else m.set(k, v); },
    appeler: () => Promise.reject(new Error("pas de réseau")),
  };
}

interface Flag extends Entree { v?: string }

test("restaurer remet l'entrée d'avant avec un ts neuf, et une pierre tombale pour « jamais vue »", () => {
  const io = memoire(), m = creerMagasin<Flag>({ cle: "t:flags", io });
  m.set("a", { v: "un", ts: 1 });
  const avant = m.instantane("a");
  m.set("a", { v: "deux", ts: 2 });
  m.restaurer("a", avant);
  expect(m.get("a")!.v).toBe("un");
  expect(m.get("a")!.ts).toBeGreaterThan(2);
  m.restaurer("b", undefined);
  expect(m.get("b")!.del).toBe(1);
  expect(m.pending().map((w) => w.key).sort()).toEqual(["a", "b"]);
  expect(m.entrees().map(([k]) => k).sort()).toEqual(["a", "b"]);
});

test("mergeRemote garde l'entrée locale au ts strictement plus récent ou égal", () => {
  const m = creerMagasin<Flag>({ cle: "t:f", io: memoire() });
  m.set("a", { v: "local", ts: 10 });
  expect(m.mergeRemote([{ key: "a", state: { v: "vieux" }, ts: 9 }, { key: "a", state: { v: "egal" }, ts: 10 }])).toBe(0);
  expect(m.mergeRemote([{ key: "a", state: { v: "neuf" }, ts: 11 }])).toBe(1);
  expect(m.get("a")!.v).toBe("neuf");
});

test("retirer enlève une ligne encore en file, faux ensuite; le délai retient les lignes récentes", () => {
  const j = creerJournal<{ id: string; note: number }>({ prefixe: "t", io: memoire() });
  j.ajouter({ id: "x", note: 3 });
  expect(j.queued(10, 60_000).rows).toEqual([]);
  expect(j.queued(10).rows.map((r) => r.id)).toEqual(["x"]);
  expect(j.retirer("x")).toBe(true);
  expect(j.retirer("x")).toBe(false);
  expect(j.queueSize()).toBe(0);
});

test("les paramètres FSRS sont relus à chaque note", () => {
  let retention = 0.9;
  const c = creerCartes({ prefixe: "t", io: memoire(), lentMs: 8000, rapideMs: 2500, parametres: () => ({ retention }) });
  const now = new Date("2026-01-01T00:00:00Z");
  c.rateGrade("k1", Rating.Good, now);
  c.rateGrade("k1", Rating.Good, new Date(now.getTime() + 86_400_000));
  const a = c.previewIntervals("k1", new Date(now.getTime() + 2 * 86_400_000))[Rating.Good]!;
  retention = 0.97;
  const b = c.previewIntervals("k1", new Date(now.getTime() + 2 * 86_400_000))[Rating.Good]!;
  expect(b).toBeLessThan(a);
});
