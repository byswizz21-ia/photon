# CAP.md · mémoire du projet « Photon »

Lu par Cap (app d'organisation) et par Claude à chaque session. Tenu à jour par Claude : règles dans CLAUDE.md, bloc « Cap ».

## État actuel

Fait : v1.5.0 publiée (notes indépendantes, une note par carte + carnet)
Fait : `integration` testée en vrai le 11/12 (`npm run dev:test`, profil à part + menu Debug) : rien de cassé
Fait : Îlot vivant (onde, couleurs de la pochette, paroles, molette, dépôt, lecteur détachable, image) fusionné
Fait : vague « Barre » fusionnée dans `integration` le 11/12 : l'îlot devient une barre en verre (haut/bas, hauteur, widgets compacts), vrai verre flouté, aurora multicolore de la pochette, remplacement de la barre des tâches de Windows (Démarrer, apps, secours Ctrl+Alt+Maj+R) ; 388+ tests, build OK
À tester à la main : la barre combinée (verre + aurora + widgets + apps) avec Spotify, la case « Remplacer la barre des tâches », le bouton Démarrer (ouvre « Rechercher » chez Hugo)
Prochaine étape : Hugo valide les décisions de la vague Barre (voir Décisions du 11/12), puis fusion dans main et version 1.6.0
Prochaine étape : traduire l'app en anglais et préparer la vente (VENTE.md, gardé en local : le repo est public)
Fait : toutes les branches poussées sur GitHub le 14/12 (repo public, pas de release) ; pour reprendre sur un autre PC : cloner puis `git switch integration`

## Décisions

- 2026-12-20 : barre et dock masqués automatiquement par défaut (`island.autoHide`) : aucune place réservée, les apps prennent tout l'écran, la souris au bord les sort (demande de Hugo)
- 2026-12-20 : zone de notification refaite comme RetroBar/Cairo : fenêtre « Shell_TrayWnd » (titre « PhotonTray ») devant celle d'explorer.exe, chaque message retransmis à explorer.exe (rien perdu si Photon s'arrête) ; seulement quand Photon remplace la barre de Windows (barre cachée : son UI Automation ne montre plus rien)
- 2026-12-20 : les 3 directions Claude Design du dock gardées en réglage `island.dockLook` (Obsidienne par défaut) au lieu d'en choisir une (Hugo les aime toutes)
- 2026-12-20 : dock flottant (layout `dock`, branche `island-dock`) inspiré de Lucent Obsidian ; style à refaire par Claude Design (prompt : `claude-design-dock/PROMPT.md` à la racine de ergo-app, non versionné)
- 2026-12-11 : cocher « Remplacer la barre des tâches » active l'îlot ET le mode barre (Démarrer et apps vivent dans la barre), barre calée sur le bord de l'écran entier
- 2026-12-11 : verre de l'îlot par défaut = fond d'écran flouté (zéro coût, visible dans OBS) ; « flou réel » en option (rend l'îlot invisible dans les captures)
- 2026-12-11 : widgets de la barre propres à chaque profil (champ `bar` du widget), seulement ceux dont le manifest a `bar`
- 2026-11-04 : branche `urgot` séparée, jamais fusionnée dans main (la version de base ne doit pas changer)
- 2026-11-19 : nouvelles fonctionnalités dans une branche + worktree chacune, fusionnées d'abord dans une branche d'intégration (sessions parallèles, main reste publiable)
- 2026-12-11 : onde de l'Îlot dessinée sur un canvas, seule exception à « animations sur transform/opacity » (pas de mise en page, s'arrête au silence)
- 2026-12-11 : menu Debug dans la zone de notification seulement en dev ou avec `--photon-debug` (`--debug` est pris par Electron/Node et l'empêche de démarrer)
- 2026-11-19 : micro coupé sans raccourci par défaut ni repli (un raccourci global pris en silence vole la touche à Teams, VS Code…)

## Journal

- 2026-12-20 : auto-masquage de la barre et du dock (Island.svelte, réglage `autoHide`, zones de travail recalculées quand la barre change) → fusion dans main et version 1.6.0.
- 2026-12-20 : flèche des icônes cachées (src/main/notifyArea.cs/.ts, TrayButton.svelte), Maj+clic = nouvelle fenêtre → Hugo teste clics gauche/droit sur Lightshot, Wallpaper Engine.
- 2026-12-20 : dock : repères d'apps plus visibles, mélangeur au clic sur le volume (BarVolume), largeur des widgets dans le dock (`bar.dock`) ; clic droit sur une app (épingler, nouvelle fenêtre, fermer) et pastille du nombre de fenêtres → Hugo teste hors jeu (osu! en plein écran cachait le dock).
- 2026-12-20 : dock en 3 styles (dock.css, tokens --dock-*, PhotonButton, widgets sans capsule) → Hugo teste en vrai avec de la musique, puis fusion de `island-dock` dans `integration`.
- 2026-12-20 : mode Dock (pilule flottante centrée : apps, îlot, widgets), branche `island-dock` depuis `integration` → design Claude Design (verre translucide, widgets sans capsules, bouton Photon), puis l'implémenter.
- 2026-12-14 : toutes les branches poussées sur GitHub sans release, pour travailler depuis un autre PC → suite du travail sur `integration`, puis main + 1.6.0.
- 2026-12-11 : vague Barre relancée après la limite d'usage (4 agents : bar, taskbar, aurora, glass) et fusionnée dans `integration` (conflits « garder les deux », verre posé sur barre/capsules/menu, Démarrer + apps déplacés dans la barre, onde selon le bord) → test à la main, décisions, main + 1.6.0.
- 2026-12-11 : 3 agents (island-wave, island-music, island-actions) fusionnés dans `integration` (conflits « garder les deux », `islandMusic` de actions renommé `islandPlayer`), 370 tests, rendu combiné vérifié → test à la main du glisser-déposer, design de l'Îlot.
- 2026-12-11 : `npm run dev:test` (profil de test à part, plugin d'exemple) + menu Debug (îlot, pop-ups système, Claude Code, annonces, barre de jeu) ; test en vrai de `integration` OK, téléphone non testé (réseau Windows « Public ») → commit puis main + 1.6.0.
- 2026-11-22 : branches bridge, media-plus, clipboard-plus, widgets-6, winnotify, gamebar, capture, desktop-pins finies (CHANGELOG/README, test webm sans Buffer) et commitées → revue, intégration, hud.
- 2026-11-06 : projet lié à Cap.
