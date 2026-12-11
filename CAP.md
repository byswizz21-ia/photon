# CAP.md · mémoire du projet « Photon »

Lu par Cap (app d'organisation) et par Claude à chaque session. Tenu à jour par Claude : règles dans CLAUDE.md, bloc « Cap ».

## État actuel

Fait : v1.5.0 publiée (notes indépendantes, une note par carte + carnet)
Fait : 11 branches fusionnées dans `integration` (worktree `../ergo-app-integration`), au vert (typecheck, lint, 349 tests)
Fait : test en vrai de `integration` le 11/12 sur un profil à part (`npm run dev:test`) : 18 widgets sans erreur, Îlot + 9 pop-ups système, Claude Code, point d'entrée local et ses protections, tuiles, barre de jeu, enregistrement d'écran, widget sur le bureau
Fait : thème Urgot sur la branche `urgot` (jamais fusionnée dans main), pré-release 1.3.0-urgot
Fait : Îlot vivant (inspiré de Lucent) fusionné dans `integration` : onde musicale sur la pilule, couleurs de la pochette, paroles en direct, molette = volume, dépôt de fichiers vers l'Étagère, lecteur détachable, image ou GIF
À tester à la main : vrai glisser depuis l'Explorateur sur l'îlot, molette et paroles avec Spotify ouvert
Prochaine étape : Hugo refait le design de l'Îlot (Claude Design), puis fusion de `integration` dans main et version 1.6.0
Prochaine étape : brancher les annonces des widgets sur `showIslandActivity` de l'Îlot
Bloquant : repo privé, l'ami ne peut pas télécharger la release Urgot

## Décisions

- 2026-11-04 : branche `urgot` séparée, jamais fusionnée dans main (la version de base ne doit pas changer)
- 2026-11-19 : nouvelles fonctionnalités dans une branche + worktree chacune, fusionnées d'abord dans une branche d'intégration (sessions parallèles, main reste publiable)
- 2026-12-11 : onde de l'Îlot dessinée sur un canvas, seule exception à « animations sur transform/opacity » (pas de mise en page, s'arrête au silence)
- 2026-12-11 : menu Debug dans la zone de notification seulement en dev ou avec `--photon-debug` (`--debug` est pris par Electron/Node et l'empêche de démarrer)
- 2026-11-19 : micro coupé sans raccourci par défaut ni repli (un raccourci global pris en silence vole la touche à Teams, VS Code…)

## Journal

- 2026-12-11 : 3 agents (island-wave, island-music, island-actions) fusionnés dans `integration` (conflits « garder les deux », `islandMusic` de actions renommé `islandPlayer`), 370 tests, rendu combiné vérifié → test à la main du glisser-déposer, design de l'Îlot.
- 2026-12-11 : `npm run dev:test` (profil de test à part, plugin d'exemple) + menu Debug (îlot, pop-ups système, Claude Code, annonces, barre de jeu) ; test en vrai de `integration` OK, téléphone non testé (réseau Windows « Public ») → commit puis main + 1.6.0.
- 2026-11-22 : branches bridge, media-plus, clipboard-plus, widgets-6, winnotify, gamebar, capture, desktop-pins finies (CHANGELOG/README, test webm sans Buffer) et commitées → revue, intégration, hud.
- 2026-11-06 : projet lié à Cap.
