# quiz-core

The shared core of three quiz apps (maps, time, flashcards): FSRS cards, answer log, offline-first sync with
`/api/sync` and `/api/log`, Test mode draw. TypeScript sources with no build, public repo, imported by each app as a
git dependency pinned to a tag (`github:s0lness/quiz-core#vX.Y.Z`).

## Run

```sh
bun install
bun run check   # bun test (tests/) then tsc --noEmit
```

`tests/` locks the primitives without an app (Undo, merge, log delay, FSRS parameters). The rest is checked in time
(`bun run check`: rules, merge, log, client wired to the real Functions), then in maps (`bun run build`).

## Modules

- `src/io.ts`: the `Io` interface (`read`, `write`, `request`) every app passes, and `browserIo`.
- `src/store.ts`: `createStore<R>({ storageKey, io, keyPrefix? })`, a key → timestamped entry store (`ts`, `del` for
  a tombstone), the most recent ts wins. `entries()` walks everything (no copy, tombstones included), `snapshot` and
  `restore` for Undo (restore sets a fresh ts; "never seen" becomes a tombstone). An app syncs its other data (flags,
  edits...) through stores with a key prefix.
- `src/cards.ts`: `createCards({ prefix, io, slowMs, fastMs, params? })`, built on a store, one card per key under
  `<prefix>:fsrs` and `<prefix>:fsrs:dirty`. `params` (retention, weights) is read at every rating, the scheduler is
  rebuilt when they change. The Review pick stays in each app: it builds on `live`, `isDue` and `retrievability` (or
  `recall`, with the current parameters).
- `src/log.ts`: `createLog<Row extends { id }>({ prefix, io })`, queues `<prefix>:logq` and `<prefix>:testq` bounded
  at 5,000 and 500. `logAnswer` (fresh id and `ts`) or `add` (row as is), `remove(id)` while it is queued,
  `localRows(keep)`.
- `src/sync.ts`: `createSync({ prefix, io, stores, log, disabled, logDelayMs? })`, keys `<prefix>:user` and
  `<prefix>:sync:cursor`. A received row goes to the store whose `keyPrefix` starts its key, otherwise to the one
  without a prefix. `disabled` true = no call (dev server without an API). `logDelayMs`: a row leaves only after this
  delay in the queue (the Undo window; a reloaded page keeps none).
- `src/test.ts`: bag without replacement, score, median, duration formats.

## Release

Bump the version in `package.json`, commit and push a `vX.Y.Z` tag on `main`. In each app:
`bun add github:s0lness/quiz-core#vX.Y.Z`, check, push. No registry, no token.

## Pitfalls

- No dependency on Vite, nor on the DOM outside `sync.ts` (`window`, `document`, `navigator`): flashcards builds
  with `bun build`.
- CRITICAL: `mergeRemote` merges into the current local state, a local entry with a strictly newer `ts` stays. Never
  a bulk replace.
- `ts-fsrs` stays on 5 (peer dependency `^5`): 6 is a different API.
- Storage keys, wire fields and each app's D1 tables never change (`maps:`, `time:`, `<prefix>:fsrs`, `carte` in a
  test row): renaming them would orphan the data already on devices and in D1.
- User-facing strings are French (`BUCKETS`, `fmtInterval`, `fmtSec`, `fmtDur`): the three apps are in French.
- Public repo: nothing specific to an app or a machine here (no data, key or local path).
