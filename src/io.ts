export interface Io {
  read(key: string): string | null;
  /** Writes the pairs in order, null removes the key. A full storage stops silently at the first refused pair. */
  write(...pairs: [key: string, value: string | null][]): void;
  request(path: string, init: RequestInit): Promise<Response>;
}

export const browserIo: Io = {
  read(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  write(...pairs) {
    try {
      for (const [k, v] of pairs) {
        if (v === null) localStorage.removeItem(k);
        else localStorage.setItem(k, v);
      }
    } catch { /* storage full or unavailable */ }
  },
  request: (path, init) => fetch(path, init),
};
