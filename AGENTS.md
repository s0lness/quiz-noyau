# quiz-noyau

Le noyau commun des quiz de Sylve (maps, time, bientôt flashcards) : cartes FSRS, journal des réponses, synchro hors
ligne d'abord avec `/api/sync` et `/api/log`, tirage du mode Test. Sources TypeScript sans build, publiées
dans le registre npm privé de GitHub Packages (`@s0lness/quiz-noyau`) et importées telles quelles par chaque app.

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

Version montée dans `package.json`, commit et tag `vX.Y.Z` sur `main`, puis
`GITHUB_PACKAGES_TOKEN=$(gh auth token) bun publish`. Dans chaque app :
`GITHUB_PACKAGES_TOKEN=$(gh auth token) bun add @s0lness/quiz-noyau@X.Y.Z`, check, push.

`bunfig.toml` (ici et dans chaque app) lit le registre `@s0lness` avec `$GITHUB_PACKAGES_TOKEN`. Bun ignore tout
jeton pour une dépendance `github:` privée (404) : d'où le registre plutôt qu'une dépendance git.

## Pièges

- Aucune dépendance à Vite ni au DOM hors de `synchro.ts` (`window`, `document`, `navigator`) : flashcards se
  construit avec `bun build`.
- CRITIQUE : `mergeRemote` fusionne dans l'état local courant, une entrée locale au `ts` strictement plus récent
  reste. Jamais de remplacement en bloc.
- `ts-fsrs` reste en 5 (dépendance pair `^5`) : la 6 est une autre API.
- Les préfixes de clés et les tables D1 de chaque app ne changent jamais : `maps:`, `time:`.
- Paquet privé : chaque projet Pages porte la variable `GITHUB_PACKAGES_TOKEN` (jeton GitHub classique, lecture des
  paquets seulement). Sans elle, `bun install` répond 401 et le déploiement échoue.
