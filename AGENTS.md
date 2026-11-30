# quiz-noyau

Le noyau commun des quiz de Sylve (maps, time, bientôt flashcards) : cartes FSRS, journal des réponses, synchro hors
ligne d'abord avec `/api/sync` et `/api/log`, tirage du mode Test. Sources TypeScript sans build, importées telles
quelles par chaque app (`"quiz-noyau": "github:s0lness/quiz-noyau#vN"`, commit figé par le `bun.lock` de l'app).

## Lancer

```sh
bun install
bun run check   # tsc --noEmit
```

Les tests vivent dans time (`bun run check` de time) : règles, fusion, journal, client relié aux vraies Functions.
Un changement ici se vérifie là, puis dans maps (`bun run build`).

## Modules

- `src/io.ts` : l'interface `Io` (`lire`, `ecrire`, `appeler`) que chaque app passe, et `ioNavigateur`.
- `src/cartes.ts` : `creerCartes({ prefixe, io, lentMs, rapideMs })`, une carte par `carte:mode:item` sous
  `<prefixe>:fsrs` et `<prefixe>:fsrs:dirty`. Le tirage de Révision (`pick`) reste dans chaque app : il construit
  sur `live`, `isDue` et `retrievability`.
- `src/journal.ts` : `creerJournal<Ligne>({ prefixe, io })`, files `<prefixe>:logq` et `<prefixe>:testq` bornées à
  5 000 et 500.
- `src/synchro.ts` : `creerSynchro({ prefixe, io, cartes, journal, coupe })`, clés `<prefixe>:user` et
  `<prefixe>:sync:cursor`. `coupe` vrai = aucun appel (serveur de dev sans API).
- `src/test.ts` : sac sans remise, score, médiane, formats de durée.

## Publier une version

Commit sur `main`, tag `vN` poussé, puis dans chaque app `bun add github:s0lness/quiz-noyau#vN`, check, push.

## Pièges

- Aucune dépendance à Vite ni au DOM hors de `synchro.ts` (`window`, `document`, `navigator`) : flashcards se
  construit avec `bun build`.
- CRITIQUE : `mergeRemote` fusionne dans l'état local courant, une entrée locale au `ts` strictement plus récent
  reste. Jamais de remplacement en bloc.
- `ts-fsrs` reste en 5 (dépendance pair `^5`) : la 6 est une autre API.
- Les préfixes de clés et les tables D1 de chaque app ne changent jamais : `maps:`, `time:`.
- Dépôt privé pour l'instant : Pages lit la dépendance avec le jeton GitHub posé dans chaque projet (voir l'AGENTS.md
  de l'app).
