// Offline-first sync with /api/sync and /api/log: localStorage stays the working copy.
// Triggers: load, 2 s after an answer, `online`, `visibilitychange`. A `dead` response (no API, expired
// auth session, no database) stops the calls for the life of the page.
import type { SyncedStore, Wire } from "./store";
import type { Io } from "./io";
import type { Log } from "./log";

const DEBOUNCE_MS = 2000;
const LOG_BATCH = 500;

interface SyncRes { user?: string; switched?: boolean; cursor: number; cards: Wire[] }

export interface SyncOptions {
  /** keys `<prefix>:sync:cursor` and `<prefix>:user` */
  prefix: string;
  io: Io;
  /** the stores sent on /api/sync; a received row goes to the one whose `keyPrefix` starts its key, otherwise to the
   *  one without a prefix */
  stores: SyncedStore[];
  log: Log;
  /** true on a dev server without /api: no call at all */
  disabled: boolean;
  /** a log row leaves only after this delay in the queue (Undo window) */
  logDelayMs?: number;
}

export function createSync({ prefix, io, stores, log, disabled: off, logDelayMs = 0 }: SyncOptions) {
  const CURSOR = `${prefix}:sync:cursor`;
  const USER = `${prefix}:user`;
  let disabled = off;
  let running: Promise<void> | null = null;
  let again = false;
  let timer = 0;
  let onRemote: () => void = () => {};
  let onUser: (email: string) => void = () => {};
  let confirmed = false;
  let conflict = false;

  const storedUser = (): string => io.read(USER) ?? "";
  const cursor = (): number => Number(io.read(CURSOR)) || 0;
  const isJson = (r: Response): boolean => (r.headers.get("content-type") ?? "").includes("application/json");
  const dead = (r: Response): boolean =>
    r.type === "opaqueredirect" || r.status === 401 || r.status === 404 || r.status === 503 || (r.ok && !isJson(r));

  const fallback = stores.find((m) => !m.keyPrefix);
  const storeFor = (key: string): SyncedStore | undefined => stores.find((m) => m.keyPrefix && key.startsWith(m.keyPrefix)) ?? fallback;
  const pending = (): Wire[] => stores.flatMap((m) => m.pending());
  function mergeRemote(rows: Wire[]): number {
    const byStore = new Map<SyncedStore, Wire[]>();
    for (const w of rows) { const m = storeFor(w.key); if (m) byStore.set(m, [...(byStore.get(m) ?? []), w]); }
    let n = 0;
    for (const [m, ws] of byStore) n += m.mergeRemote(ws);
    return n;
  }
  const hasPending = (): boolean => stores.some((m) => m.hasPending());

  async function post<T>(path: string, body: unknown, keepalive = false): Promise<T | null> {
    if (disabled || !navigator.onLine) return null;
    try {
      const r = await io.request(path, {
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
    const sent = pending();
    const as = storedUser();
    const res = await post<SyncRes>("/api/sync", { as, cursor: cursor(), cards: sent }, keepalive);
    if (res?.user && as && (res.switched || res.user !== as)) {
      for (const m of stores) m.wipeLocal();
      log.clearQueues();
      confirmed = false;
      io.write([USER, res.user], [CURSOR, null]);
      onUser(res.user);
      onRemote();
      again = true;
      return;
    }
    if (res && Array.isArray(res.cards)) {
      if (res.user && !as) io.write([USER, res.user]);
      if (res.user) { confirmed = true; onUser(res.user); }
      for (const m of stores) m.markSent(sent);
      const changed = mergeRemote(res.cards);
      io.write([CURSOR, String(Number(res.cursor) || 0)]);
      if (changed) onRemote();
    }
    if (confirmed) await flushLog(keepalive);
  }

  async function flushLog(keepalive: boolean): Promise<void> {
    if (!log.queueSize()) return;
    const before = log.queueSize();
    const { rows, tests } = log.queued(keepalive ? 100 : LOG_BATCH, keepalive ? 0 : logDelayMs);
    if (!rows.length && !tests.length) { waitForDelay(); return; }
    conflict = false;
    const res = await post<{ inserted: number }>("/api/log", { as: storedUser(), rows, tests }, keepalive);
    if (res) {
      log.dropFlushed(rows.map((r) => r.id), tests.map((t) => t.id));
      const left = log.queueSize();
      if (!keepalive && left && left < before) again = true;
      else if (left) waitForDelay();
    } else if (conflict) {
      conflict = false;
      confirmed = false;
      again = true;
    }
  }

  /** Called while another one runs, it asks for one more and returns the running one. */
  function syncNow(keepalive = false): Promise<void> {
    if (running) { again = true; return running; }
    running = round(keepalive).catch(() => {}).finally(() => {
      running = null;
      if (again) { again = false; if (!disabled) void syncNow(); }
    });
    return running;
  }

  /** Rows held back by the delay: one more sync once it has passed. */
  function waitForDelay(): void {
    if (logDelayMs && !disabled) { clearTimeout(timer); timer = window.setTimeout(() => void syncNow(), logDelayMs); }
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
        if (hasPending() || log.queueSize()) void syncNow(true);
      } else void syncNow();
    });
  }

  async function getJson<T>(path: string): Promise<T | null> {
    if (disabled || !navigator.onLine) return null;
    try {
      const r = await io.request(path, { redirect: "manual" });
      if (dead(r)) { disabled = true; return null; }
      return r.ok ? ((await r.json()) as T) : null;
    } catch {
      return null;
    }
  }

  return { syncNow, scheduleSync, apiAvailable, initSync, getJson };
}
