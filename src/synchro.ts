// Synchro hors ligne d'abord avec /api/sync et /api/log: localStorage reste la copie de travail.
// Déclencheurs: chargement, 2 s après une réponse, `online`, `visibilitychange`. Une réponse `dead` (pas d'API,
// session Access expirée, pas de base) coupe les appels pour la vie de la page.
import type { Cartes, Wire } from "./cartes";
import type { Io } from "./io";
import type { Journal } from "./journal";

const DEBOUNCE_MS = 2000;
const LOG_BATCH = 500;

interface SyncRes { user?: string; switched?: boolean; cursor: number; cards: Wire[] }

export interface ReglagesSynchro {
  /** clés `<prefixe>:sync:cursor` et `<prefixe>:user` */
  prefixe: string;
  io: Io;
  cartes: Pick<Cartes, "pending" | "markSent" | "mergeRemote" | "hasPending" | "wipeLocal">;
  journal: Journal;
  /** vrai sur un serveur de dev sans /api: aucun appel */
  coupe: boolean;
}

export function creerSynchro({ prefixe, io, cartes, journal, coupe }: ReglagesSynchro) {
  const CURSOR = `${prefixe}:sync:cursor`;
  const USER = `${prefixe}:user`;
  let disabled = coupe;
  let running: Promise<void> | null = null;
  let again = false;
  let timer = 0;
  let onRemote: () => void = () => {};
  let onUser: (email: string) => void = () => {};
  let confirmed = false;
  let conflict = false;

  const storedUser = (): string => io.lire(USER) ?? "";
  const cursor = (): number => Number(io.lire(CURSOR)) || 0;
  const isJson = (r: Response): boolean => (r.headers.get("content-type") ?? "").includes("application/json");
  const dead = (r: Response): boolean =>
    r.type === "opaqueredirect" || r.status === 401 || r.status === 404 || r.status === 503 || (r.ok && !isJson(r));

  async function post<T>(path: string, body: unknown, keepalive = false): Promise<T | null> {
    if (disabled || !navigator.onLine) return null;
    try {
      const r = await io.appeler(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        redirect: "manual",
        keepalive,
      });
      if (dead(r)) { disabled = true; return null; }
      if (r.status === 409) conflict = true;
      return r.ok ? ((await r.json()) as T) : null;
    } catch {
      return null;
    }
  }

  async function round(keepalive: boolean): Promise<void> {
    const sent = cartes.pending();
    const as = storedUser();
    const res = await post<SyncRes>("/api/sync", { as, cursor: cursor(), cards: sent }, keepalive);
    if (res?.user && as && (res.switched || res.user !== as)) {
      cartes.wipeLocal();
      journal.clearQueues();
      confirmed = false;
      io.ecrire([USER, res.user], [CURSOR, null]);
      onUser(res.user);
      onRemote();
      again = true;
      return;
    }
    if (res && Array.isArray(res.cards)) {
      if (res.user && !as) io.ecrire([USER, res.user]);
      if (res.user) { confirmed = true; onUser(res.user); }
      cartes.markSent(sent);
      const changed = cartes.mergeRemote(res.cards);
      io.ecrire([CURSOR, String(Number(res.cursor) || 0)]);
      if (changed) onRemote();
    }
    if (confirmed) await flushLog(keepalive);
  }

  async function flushLog(keepalive: boolean): Promise<void> {
    if (!journal.queueSize()) return;
    const before = journal.queueSize();
    const { rows, tests } = journal.queued(keepalive ? 100 : LOG_BATCH);
    conflict = false;
    const res = await post<{ inserted: number }>("/api/log", { as: storedUser(), rows, tests }, keepalive);
    if (res) {
      journal.dropFlushed(rows.map((r) => r.id), tests.map((t) => t.id));
      const left = journal.queueSize();
      if (!keepalive && left && left < before) again = true;
    } else if (conflict) {
      conflict = false;
      confirmed = false;
      again = true;
    }
  }

  /** Appelée pendant qu'une autre tourne, elle en demande une de plus et rend celle en cours. */
  function syncNow(keepalive = false): Promise<void> {
    if (running) { again = true; return running; }
    running = round(keepalive).catch(() => {}).finally(() => {
      running = null;
      if (again) { again = false; if (!disabled) void syncNow(); }
    });
    return running;
  }

  function scheduleSync(): void {
    if (disabled) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => void syncNow(), DEBOUNCE_MS);
  }

  const apiAvailable = (): boolean => !disabled && navigator.onLine;

  function initSync(remoteChanged: () => void, userKnown: (email: string) => void = () => {}): void {
    onRemote = remoteChanged;
    onUser = userKnown;
    void syncNow();
    window.addEventListener("online", () => void syncNow());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        if (cartes.hasPending() || journal.queueSize()) void syncNow(true);
      } else void syncNow();
    });
  }

  async function getJson<T>(path: string): Promise<T | null> {
    if (disabled || !navigator.onLine) return null;
    try {
      const r = await io.appeler(path, { redirect: "manual" });
      if (dead(r)) { disabled = true; return null; }
      return r.ok ? ((await r.json()) as T) : null;
    } catch {
      return null;
    }
  }

  return { syncNow, scheduleSync, apiAvailable, initSync, getJson };
}
