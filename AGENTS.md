# quiz-noyau

Le noyau commun des quiz de Sylve (maps, time, flashcards) : cartes FSRS, journal des réponses, synchro hors
ligne d'abord avec `/api/sync` et `/api/log`, tirage du mode Test. Sources TypeScript sans build, publiées
dans le registre npm privé de GitHub Packages (`@s0lness/quiz-noyau`) et importées telles quelles par chaque app.

## Lancer

```sh
bun install
bun run check   # bun test (tests/) puis tsc --noEmit
```

`tests/` verrouille les primitives sans app (Undo, fusion, délai du journal, paramètres FSRS). Le reste se vérifie dans
time (`bun run check` : règles, fusion, journal, client relié aux vraies Functions), puis dans maps (`bun run build`).

## Modules

- `src/io.ts` : l'interface `Io` (`lire`, `ecrire`, `appeler`) que chaque app passe, et `ioNavigateur`.
- `src/magasin.ts` : `creerMagasin<R>({ cle, io, prefixeCle? })`, un magasin clé → entrée datée (`ts`, `del` pour
  une pierre tombale), le ts le plus récent gagne. `entrees()` pour tout parcourir (sans copie, pierres tombales comprises), `instantane` et `restaurer` pour l'Undo (restaurer met un ts neuf;
  « jamais vue » devient une pierre tombale). Une app synchronise ses autres données (flags, éditions...) par des
  magasins à préfixe de clé.
- `src/cartes.ts` : `creerCartes({ prefixe, io, lentMs, rapideMs, parametres? })`, bâti sur un magasin, une carte par
  clé sous `<prefixe>:fsrs` et `<prefixe>:fsrs:dirty`. `parametres` (rétention, poids) est lu à chaque note, le
  planificateur refait quand ils changent. Le tirage de Révision (`pick`) reste dans chaque app : il construit sur
  `live`, `isDue` et `retrievability` (ou `rappel`, avec les paramètres courants).
- `src/journal.ts` : `creerJournal<Ligne extends { id }>({ prefixe, io })`, files `<prefixe>:logq` et `<prefixe>:testq`
  bornées à 5 000 et 500. `logAnswer` (id et `ts` neufs) ou `ajouter` (ligne telle quelle), `retirer(id)` tant
  qu'elle est en file, `localRows(garde)`.
- `src/synchro.ts` : `creerSynchro({ prefixe, io, magasins, journal, coupe, delaiJournalMs? })`, clés `<prefixe>:user`
  et `<prefixe>:sync:cursor`. Une ligne reçue va au magasin dont `prefixeCle` ouvre sa clé, sinon à celui qui n'en a
  pas. `coupe` vrai = aucun appel (serveur de dev sans API). `delaiJournalMs` : une ligne ne part qu'après ce délai en
  file (la fenêtre d'Undo; une page rechargée n'en garde aucune).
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
