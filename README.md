**The shared core of three small spaced-repetition quiz apps: FSRS cards, an answer log, offline-first sync and a test draw.**

TypeScript sources with no build step, used by a geography quiz, a time-telling quiz and a flashcards app.

## Install

```sh
bun add github:s0lness/quiz-core#v3.0.0 ts-fsrs@^5
```

Imports are per module, as TypeScript sources: the app's bundler (Vite, `bun build`) compiles them.

## Modules

| Import | What it does |
|---|---|
| `@s0lness/quiz-core/io` | The `Io` interface (`read`, `write`, `request`) every module goes through, and `browserIo` over `localStorage` and `fetch` |
| `@s0lness/quiz-core/store` | A key-value store of timestamped entries: the newest `ts` wins, deletions are tombstones, snapshots for undo |
| `@s0lness/quiz-core/cards` | FSRS cards on top of a store: `rate` from a right/wrong answer and its speed, `counts`, `nextDue`, `isDue`, `retrievability` |
| `@s0lness/quiz-core/log` | Bounded queues of answer rows and test results, waiting to be sent |
| `@s0lness/quiz-core/sync` | Offline-first sync of the stores and the log against `/api/sync` and `/api/log` |
| `@s0lness/quiz-core/test` | Test mode: draw without replacement, score, median, duration formats |

## Use

```ts
import { browserIo as io } from "@s0lness/quiz-core/io";
import { createCards, cardKey } from "@s0lness/quiz-core/cards";
import { createLog } from "@s0lness/quiz-core/log";
import { createSync } from "@s0lness/quiz-core/sync";

const cards = createCards({ prefix: "quiz", io, slowMs: 8000, fastMs: 2500 });
const log = createLog<{ id: string; ok: boolean }>({ prefix: "quiz", io });
const { syncNow } = createSync({ prefix: "quiz", io, stores: [cards], log, disabled: false });

cards.rate(cardKey("capitals", "name", "FR"), true, 1800);
void syncNow();
```

A correct answer slower than `slowMs` is rated Hard, faster than `fastMs` Easy, Good in between. Every key in `localStorage` starts with `prefix`. User-facing strings (progress buckets, durations) are in French.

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
