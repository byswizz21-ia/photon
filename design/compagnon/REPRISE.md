# Compagnon : note de reprise (pour l'autre PC)

20 décembre 2026. Le compagnon a été construit sur la branche `compagnon-planche`, partie de `main` en
1.5.0 (`31f3f83`). La 1.6 est préparée sur l'autre PC : cette note sert à reporter le compagnon dedans.

## État

| Étape          | Commit             | État                                                     |
| -------------- | ------------------ | -------------------------------------------------------- |
| Planche, spec  | `56bd4ed`, `a4ed12b` | Fait                                                   |
| V0 · Il vit    | `2363427`          | Fait, validé                                             |
| V1 · Il répond | `a46a943`          | Fait, validé                                             |
| V2 · Il agit   | `8a1d958`          | Fait, validé                                             |
| V3 · Il prévient | `a6e6e5b`        | Fait, validé                                             |
| V4 · Il aide   | `606b01e`          | Fait, validé                                             |
| Musique Google | `546a2a0`          | Hors compagnon : connexion Google rétablie (identité Electron sur ses pages de connexion) |
| V5 · Il vibe   | commit « Compagnon V5 : il vibe (à valider) » | Codé, tests au vert, **pas encore validé par Hugo dans l'app** |

Au moment du push : `npm run typecheck`, `npm run lint` et `npm test` au vert (84 fichiers, 564 tests).

Détail du comportement, de l'architecture et des étapes : [SPEC.md](SPEC.md) (cases du V5 non cochées
tant que Hugo n'a pas validé).

## V5 · Il vibe (mode concert)

- Casque quand la musique de Photon joue : lecteurs web (`audio-state-changed` dans `src/main/music.ts`)
  et Spotify relu toutes les 5 s. Endormi, il garde le casque.
- Oreille : le son du PC (loopback Windows) accordé au seul calque qui porte le corps, via le
  gestionnaire d'écran de `src/main/backdrop.ts` → `captureFor` de `src/main/companion/groove.ts`.
  Analysé sur place, rien n'est enregistré ni envoyé.
- Danse sur le beat (`renderer/companion/rhythm.ts`, `groove.ts`, `dance.ts`), aura spectre, notes,
  drop (vrille, onde de choc `Shockwave.svelte`, bords lumineux) dessinés dans `draw.ts`.
- Humeur du morceau : calme, groove, fou ; en fou, saut vers une fenêtre voisine au plus toutes les
  20 s (`hop.ts`).
- Mode écoute : micro en permanence (menu du clic droit, action `mic`, ou Réglages), danse si
  battements réguliers (`listen.ts`).
- Réglages : deux champs optionnels `companion.groove` (défaut `true`) et `companion.mic` (défaut
  `false`) dans `src/shared/model.ts`, avec valeur par défaut dans `parseCompanion`. Pas de migration.
- Valeurs d'animation : `renderer/companion/tuning.ts`.

## Reste à faire

1. Hugo valide le V5 dans l'app (`npm run dev`).
2. Animations du V5 refaites dans Claude Design : planche du 14 décembre 2026,
   https://claude.ai/artifact/7MsKkL94wjpFPo6618PVhp (fichier `project/Main.dc.html`). Pas encore
   relue par Hugo. Une fois ses retours donnés, reporter les valeurs des fiches dans `dance.ts`,
   `draw.ts`, `tuning.ts` (et `listen.ts`, `rhythm.ts` si besoin).
3. Cocher le V5 dans `SPEC.md` et dans la Claude Doc de la spec.
4. Plus tard : karaoké (paroles synchronisées), vinyle de la pochette, geste de DJ.

## Reporter dans la 1.6

Les commits sont rangés par étape : le plus simple est un rebase de `compagnon-planche` sur la 1.6,
ou un cherry-pick des commits dans l'ordre du tableau (`git log --oneline 31f3f83..compagnon-planche`).

Points de conflit probables, à fusionner à la main :

- `src/shared/model.ts` et `model.test.ts` : réglages `companion` (champs V0 à V5, tous optionnels avec
  défaut dans `parseCompanion`). Si la 1.6 a ajouté des étapes à `MIGRATIONS`, garder les siennes et
  n'en ajouter aucune pour le compagnon (aucun renommage).
- `src/shared/api.ts` : types `Companion*` et ajouts à l'API de Photon.
- `src/main/index.ts` : démarrage (`startCompanion`, `startBrain`, `startBrief`, `startGroove`,
  `startMcp`) et `updateSettings`.
- `src/main/ipc.ts`, `src/main/music.ts`, `src/main/backdrop.ts`, `src/main/notify.ts`,
  `src/main/search/search.ts`, `src/main/shortcut.ts`, `src/main/toast.ts`.
- `src/renderer/theme/SettingsPanel.svelte` (section Compagnon), `src/renderer/App.svelte`,
  `src/renderer/lib/shared.svelte.ts`, `src/renderer/tokens.css`.
- Widgets touchés : `claude` (`Approval`, `Markdown`, nouveau `Visual`), `notes/notebook.ts`,
  `todo/Todo.svelte`, et `src/shared/notebook.ts`, `src/shared/todo.ts` (outils du compagnon).
- Version et CHANGELOG : rien n'a été touché ici, c'est à la 1.6 de les écrire.

Fichiers neufs, sans conflit : `src/main/companion/*`, `src/main/windows.{cs,ts}`, `src/main/mcp.ts`,
`src/preload/companion.ts`, `src/renderer/companion.html`, `src/renderer/companion/*`.

Après la fusion : `npm run typecheck`, `npm run lint`, `npm test`, puis `npm run dev` pour vérifier le
compagnon (calques, bulle, outils, musique).
