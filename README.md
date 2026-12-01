**The shared core of three small spaced-repetition quiz apps: FSRS cards, an answer log, offline-first sync and a test draw.**

TypeScript sources with no build step, used by a geography quiz, a time-telling quiz and a flashcards app. The identifiers are in French (`creerCartes` = create cards, `journal` = log, `synchro` = sync).

## Install

```sh
bun add github:s0lness/quiz-noyau#v2.1.1 ts-fsrs@^5
```

Imports are per module, as TypeScript sources: the app's bundler (Vite, `bun build`) compiles them.

## Modules

| Import | What it does |
|---|---|
| `@s0lness/quiz-noyau/io` | The `Io` interface (`lire`, `ecrire`, `appeler`: read, write, fetch) every module goes through, and `ioNavigateur` over `localStorage` and `fetch` |
| `@s0lness/quiz-noyau/magasin` | A key-value store of timestamped entries: the newest `ts` wins, deletions are tombstones, snapshots for undo |
| `@s0lness/quiz-noyau/cartes` | FSRS cards on top of a store: `rate` from a right/wrong answer and its speed, `counts`, `nextDue`, `isDue`, `retrievability` |
| `@s0lness/quiz-noyau/journal` | Bounded queues of answer rows and test results, waiting to be sent |
| `@s0lness/quiz-noyau/synchro` | Offline-first sync of the stores and the log against `/api/sync` and `/api/log` |
| `@s0lness/quiz-noyau/test` | Test mode: draw without replacement, score, median, duration formats |

## Use

```ts
import { ioNavigateur as io } from "@s0lness/quiz-noyau/io";
import { creerCartes, cardKey } from "@s0lness/quiz-noyau/cartes";
import { creerJournal } from "@s0lness/quiz-noyau/journal";
import { creerSynchro } from "@s0lness/quiz-noyau/synchro";

const cartes = creerCartes({ prefixe: "quiz", io, lentMs: 8000, rapideMs: 2500 });
const journal = creerJournal<{ id: string; ok: boolean }>({ prefixe: "quiz", io });
const { syncNow } = creerSynchro({ prefixe: "quiz", io, magasins: [cartes], journal, coupe: false });

cartes.rate(cardKey("capitals", "name", "FR"), true, 1800);
void syncNow();
```

`lentMs` and `rapideMs` turn a correct answer into Hard (slower than `lentMs`), Good or Easy (faster than `rapideMs`). Every key in `localStorage` starts with `prefixe`.

## Server

The sync expects two JSON endpoints on the same origin:

- `POST /api/sync` with `{ as, cursor, cards }` returns `{ user, cursor, cards }`: the entries changed since `cursor`. The client merges them, and a local entry with a strictly newer `ts` is kept.
- `POST /api/log` with `{ as, rows, tests }` returns `{ inserted }`. A `409` means the user changed: the client syncs again before sending.

A `401`, `404`, `503` or a redirect turns sync off for the session, so the app keeps working locally.

## Check

```sh
bun install
bun run check
```
