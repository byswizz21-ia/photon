# CAP.md · mémoire du projet « Photon »

Lu par Cap (app d'organisation) et par Claude à chaque session. Tenu à jour par Claude : règles dans CLAUDE.md, bloc « Cap ».

## État actuel

Fait : v1.5.0 publiée (notes indépendantes, une note par carte + carnet)
Fait : 10 branches de fonctionnalités (idées NotchPixel) finies et commitées, checks verts, chacune dans sa worktree `../ergo-app-<x>`
Fait : thème Urgot sur la branche `urgot` (jamais fusionnée dans main), pré-release 1.3.0-urgot
En cours : branche `hud` (pop-ups volume, luminosité, batterie sur l'Îlot), seulement `hud.cs` écrit
Prochaine étape : revue de code par branche, puis fusion dans une branche d'intégration (pas main sans accord)
Prochaine étape : brancher les annonces des widgets sur `showIslandActivity` de l'Îlot
Bloquant : repo privé, l'ami ne peut pas télécharger la release Urgot

## Décisions

- 2026-11-04 : branche `urgot` séparée, jamais fusionnée dans main (la version de base ne doit pas changer)
- 2026-11-19 : nouvelles fonctionnalités dans une branche + worktree chacune, fusionnées d'abord dans une branche d'intégration (sessions parallèles, main reste publiable)
- 2026-11-19 : micro coupé sans raccourci par défaut ni repli (un raccourci global pris en silence vole la touche à Teams, VS Code…)

## Journal

- 2026-11-22 : branches bridge, media-plus, clipboard-plus, widgets-6, winnotify, gamebar, capture, desktop-pins finies (CHANGELOG/README, test webm sans Buffer) et commitées → revue, intégration, hud.
- 2026-11-06 : projet lié à Cap.
