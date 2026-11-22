# CAP.md · mémoire du projet « Photon »

Lu par Cap (app d'organisation) et par Claude à chaque session. Tenu à jour par Claude : règles dans CLAUDE.md, bloc « Cap ».

## État actuel

Fait : v1.5.0 publiée (notes indépendantes, une note par carte + carnet)
Fait : 11 branches (Îlot + pop-ups système, bridge, phone, media-plus, clipboard-plus, widgets-6, winnotify, gamebar, capture, desktop-pins) finies et fusionnées dans la branche `integration` (worktree `../ergo-app-integration`)
Fait : `integration` au vert (typecheck, lint, 349 tests), 14 outils C# compilés, build OK, démarrage isolé sans erreur
Fait : thème Urgot sur la branche `urgot` (jamais fusionnée dans main), pré-release 1.3.0-urgot
Prochaine étape : tester `integration` en vrai (Îlot, pop-ups, barre de jeu, enregistrement, widgets sur le bureau…), puis fusion dans main et version 1.6.0
Prochaine étape : brancher les annonces des widgets sur `showIslandActivity` de l'Îlot
Bloquant : repo privé, l'ami ne peut pas télécharger la release Urgot

## Décisions

- 2026-11-04 : branche `urgot` séparée, jamais fusionnée dans main (la version de base ne doit pas changer)
- 2026-11-19 : nouvelles fonctionnalités dans une branche + worktree chacune, fusionnées d'abord dans une branche d'intégration (sessions parallèles, main reste publiable)
- 2026-11-19 : micro coupé sans raccourci par défaut ni repli (un raccourci global pris en silence vole la touche à Teams, VS Code…)
- 2026-11-22 : un seul `micmute <0|1>` dans audio.cs (celui de bridge : micro par défaut + communication, carte « Micro coupé ») ; la télécommande du téléphone passe par `toggleMic` de mic.ts
- 2026-11-22 : pop-ups système affichés seulement dans l'Îlot, sans repli (Windows montre déjà les siens)

## Journal

- 2026-11-22 : pop-ups système de l'Îlot (hud.ts, hud.cs, réglages) ; 11 branches fusionnées dans `integration`, doublon `micmute` de audio.cs (bridge/phone) unifié, qrcode-generator ajouté au lock → test en vrai puis main.
- 2026-11-22 : branches bridge, media-plus, clipboard-plus, widgets-6, winnotify, gamebar, capture, desktop-pins finies (CHANGELOG/README, test webm sans Buffer) et commitées → revue, intégration, hud.
- 2026-11-06 : projet lié à Cap.
