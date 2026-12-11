# Photon

Fenêtre glass de widgets pour Windows : Electron + Svelte 5 + TypeScript (electron-vite) + gridstack.js.
Source de vérité : le design doc https://claude.ai/artifact/PozosXRE6sFL3Cmswz6uB1 (le tenir à jour).

## Lancer depuis Windows, jamais depuis WSL

Toutes les commandes npm tournent côté Windows (PowerShell ou terminal VS Code Windows).
Depuis WSL : `powershell.exe -NoProfile -Command "cd 'C:\Users\caca\Claude\ClaudeProjet\ergo-app'; npm run dev"`.
Un `npm install` lancé dans WSL installerait les binaires Linux d'Electron.

## Commandes

- `npm run dev` : lance l'app avec rechargement à chaud
- `npm run dev:test` : lance l'app sur un profil de test à part (`%TEMP%\photon-test`, `-- --reset` pour repartir de zéro) ; menu Debug dans la zone de notification (`src/main/debug.ts`)
- `npm run typecheck`, `npm run lint`, `npm test` : toujours au vert avant un commit
- `npm run format` : formate avec Prettier
- `npm run icons` : régénère logo et icônes dans `assets/`
- `npm run dist` : installateur `.exe` dans `dist/`

## Exigences non négociables

- Instantané : la fenêtre est créée au démarrage puis seulement affichée ou cachée, jamais rechargée.
  Animations sur `transform` et `opacity` uniquement. Infos système lues seulement fenêtre visible.
  Aucun appel réseau à l'ouverture.
- Sécurité : `contextIsolation`, `sandbox`, pas de `nodeIntegration`. L'interface ne parle à Windows
  que via `window.photon`, défini dans `src/shared/api.ts`.
- Robustesse : un widget qui plante n'affiche une erreur que dans sa case. JSON écrits de façon
  atomique avec copie `.bak` (`src/main/store.ts`).
- Style : Photon Design System. Couleurs, rayons, ombres, tailles de texte et durées passent par
  les tokens de `src/renderer/tokens.css`, jamais en dur. Règles (icônes, textes en français, verre) :
  readme du design system (`Photon Design System.zip`).
- Code : TS strict, un fichier = un rôle, noms en anglais, commentaires courts en français.
  Pas de dépendance hors stack sans raison écrite.

## Profils compatibles d'une version à l'autre

Les profils de Hugo doivent survivre à chaque mise à jour. Champ nouveau = optionnel, avec valeur
par défaut dans `parse*` (`src/shared/model.ts`). Renommer un dossier de widget, une clé de réglage
ou changer un type = ajouter une étape à la fin de `MIGRATIONS` (avec test), jamais modifier une
étape publiée. Champs, widgets et réglages inconnus sont gardés tels quels (retour en arrière).

## Ajouter un widget

Copier `src/renderer/widgets/_template/` vers `src/renderer/widgets/<nom>/`, puis remplir `manifest.ts`
et le composant. Rien d'autre à toucher : l'app découvre le dossier toute seule. Guide : `README.md`.

<!-- cap:début · bloc géré par Cap, réécrit à chaque liaison : ne le modifie pas, mets tes propres règles en dehors -->

## Cap : suivi de ce projet

Ce projet est suivi dans **Cap** (l'app d'organisation de Hugo), objectif « Photon » (id `5b53fe8f-35f0-4b22-8167-1d127a070897`).
Cap lit ce dépôt (commits, `CAP.md`, TODO du code) pour savoir où en est le projet et cocher ses tâches.
Ces règles servent à ce que rien ne se perde et que Cap reste précis.

### Tâches Cap (outils MCP `cap`)

- Début de session : `lire_cap` avec `dossier` = ce dossier → tâches ouvertes du projet et leurs ids.
- Tâche finie → `modifier_tache` avec `done: true`. Travail restant découvert → `ajouter_taches` (titre qui commence par un verbe, 15 à 90 min, `estimate_min`, `goal_id` = `5b53fe8f-35f0-4b22-8167-1d127a070897`), sans doublon.
- Objectif en mode auto (`auto_sync: true` dans `lire_cap`) : fais-le sans demander, puis une ligne de compte rendu. Sinon : propose et attends l'accord de Hugo.

### Commits

- Message : `type: résumé court à l'impératif`, type parmi feat, fix, refactor, perf, docs, test, chore, style. Un commit = un seul changement cohérent.
- Commit qui termine une tâche Cap : à la fin du message, après une ligne vide, ajoute `Cap-Task: <id de la tâche>` (une ligne par tâche). Cap coche ces tâches sans hésiter.
- Jamais de secret (mot de passe, clé, `.env`) dans un commit.

### Mémoire du projet : `CAP.md`

`CAP.md` est la mémoire partagée du projet : Cap la lit, la prochaine session de Claude aussi. Ce qui n'est que dans ta mémoire perso est perdu pour Cap.
Mets-le à jour à la fin de chaque session de travail et avant chaque commit important :

- **État actuel** : réécris-le entièrement, 5 à 10 lignes, chacune préfixée `Fait :`, `En cours :`, `Prochaine étape :` ou `Bloquant :`.
- **Décisions** : ajoute chaque choix technique ou produit qui compte, `AAAA-MM-JJ : décision (raison)`. N'en efface jamais : si une décision change, ajoute la nouvelle en disant ce qu'elle remplace.
- **Journal** : ajoute une entrée EN HAUT, `AAAA-MM-JJ : ce qui a été fait → ce qui reste`, 1 à 3 lignes, faits concrets (fonctionnalités, fichiers, bugs), pas de blabla.

### Code

- Travail laissé pour plus tard : commentaire `TODO: …` (ou `FIXME: …` pour un bug connu), une phrase claire qui se comprend seule. Cap les relève.

<!-- cap:fin -->
