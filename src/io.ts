export interface Io {
  lire(cle: string): string | null;
  /** Écrit les paires dans l'ordre, null retire la clé. Un stockage plein s'arrête en silence à la première paire refusée. */
  ecrire(...paires: [cle: string, valeur: string | null][]): void;
  appeler(chemin: string, init: RequestInit): Promise<Response>;
}

export const ioNavigateur: Io = {
  lire(cle) {
    try { return localStorage.getItem(cle); } catch { return null; }
  },
  ecrire(...paires) {
    try {
      for (const [k, v] of paires) {
        if (v === null) localStorage.removeItem(k);
        else localStorage.setItem(k, v);
      }
    } catch { /* stockage plein ou indisponible */ }
  },
  appeler: (chemin, init) => fetch(chemin, init),
};
