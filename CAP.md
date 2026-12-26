# CAP.md · mémoire du projet « Photon »

Lu par Cap (app d'organisation) et par Claude à chaque session. Tenu à jour par Claude : règles dans CLAUDE.md, bloc « Cap ».

## État actuel

Fait : compagnon V7 « il vit » fusionné dans main le 26/12 : nouveau dessin, quatre matières, six skins, accessoires, balade sur la fenêtre active et ses voisines, parole spontanée, jeux de souris, réactions, nouvelle danse ; installé dans le Photon de Hugo le 26/12
Fait : optimisation des performances et widget « Ma journée » fusionnés dans main le 25/12 (pas encore de version 1.10.0)
Fait : mesuré le 25/12, PC en usage, mode performance : au repos 5,8 → 2,6 % du processeur, fenêtre ouverte avec musique 30,9 → 8,9 %, mémoire 1,4-2,0 Go → 0,8-1,2 Go (banc du 23/12, PC calme, mode éco : 6,8 → 1,0 % et 25,4 → 7,5 %)
Fait : Photon de Hugo sur ce même code depuis le 23/12, « Ma journée » connectée au vrai Cap, barre des tâches remplacée
Prochaine étape : numéro 1.10.0, installateur et release GitHub ; tester la mise à jour par l'installateur (jamais essayée avec PhotonTools.exe)
À valider par Hugo : dock immobile au repos, écran filmé à 15 images/s derrière le flou, compagnon qui danse à 30
À tester à la main : V5 « il vibe » (casque, danse) jamais validé par Hugo, visualiseur sur la vraie musique
Fait : compagnon V6 fusionné dans main le 26/12 et validé par Hugo dans son Photon : réponses rapides, mode prof à l'écran, web en Question, mémoire
Prochaine étape : message clair dans la bulle quand Claude Code n'est pas connecté, animations du V5 (design/compagnon/REPRISE.md), traduction anglaise pour la vente

## Décisions

- 2026-12-26 : parole spontanée = seul le nom de l'app active part à Claude (plus le moment et la mémoire du compagnon), jamais un titre de fenêtre ni une image (vie privée)
- 2026-12-26 : ces phrases viennent d'un processus Claude à part (haiku, sans outil ni historique, 20 s max), pour ne pas polluer la conversation ni user le quota ; « Répondre » la verse dans la conversation
- 2026-12-26 : les quatre matières du compagnon sont gardées, au choix dans les réglages, Verre par défaut (demande de Hugo)
- 2026-12-26 : balade limitée au haut de la fenêtre active et aux fenêtres à moins de 450 px, puis retour (demande de Hugo : pas d'aller à l'autre bout pour rien) ; remplace la balade sur un écran au hasard
- 2026-12-26 : la balade tire d'abord un écran au hasard, puis un bord dessus ; « en visite » passe d'un calque à l'autre avec le corps, sinon il rentrait aussitôt
- 2026-12-26 : la danse garde sa propre horloge, recalée sur les battements reconnus (avant, il se figeait dès qu'il en manquait un), et tire une figure tous les 8 battements ; amplitudes doublées
- 2026-12-26 : réactions du compagnon sans phrase ni appel à Claude (rien n'est envoyé, aucun quota) ; seule la parole spontanée utilise Claude
- 2026-12-26 : skins faits avant la 1.10.0 (demande de Hugo) ; un skin ne change que la forme, la couleur reste celle du thème et la matière un réglage à part ; remplace le report ci-dessous
- 2026-12-26 : skins du compagnon repoussés après la 1.10.0
- 2026-12-25 : processus Claude Code gardé ouvert 3 min et prélancé à l'ouverture de la bulle, au lieu d'un par question (premier mot 2,4-3,6 s → 0,7-0,9 s ; coûte ≈ 400 Mo pendant ce temps)
- 2026-12-25 : compagnon sur Sonnet effort low, la barre Photon garde le modèle par défaut (mesuré : 2 fois plus rapide qu'Opus, aussi précis sur une capture, ≈ 1 px)
- 2026-12-25 : repères du mode prof en pixels de la dernière capture, convertis par Photon ; image bornée à ce que Claude voit sans la réduire, sinon ils tombent à côté
- 2026-12-25 : mode Question = WebSearch sans WebFetch (ce mode lit les fichiers : une page piégée pourrait les faire sortir)
- 2026-12-25 : l'ancien « Bloquant : Claude Code déconnecté (OAuth) » était faux, session vérifiée active
- 2026-12-23 : boucles cadencées par `src/renderer/lib/frames.ts` (30 images/s, une seule image par battement pour toute la fenêtre) au lieu de la fréquence de l'écran : à 240 Hz, chaque image recompose une fenêtre transparente, et c'est leur nombre qui coûte, pas leur taille
- 2026-12-23 : outils C# compilés au build dans un seul `PhotonTools.exe` (un process par outil, les rares s'arrêtent après 60 s) au lieu d'un `powershell.exe` de ~110 Mo chacun (remplace Add-Type à l'exécution) ; exe non signé : un antivirus peut râler
- 2026-12-23 : applications lancées via l'Explorateur, plus enfants de Photon
- 2026-12-23 : dock sans animation au repos (logo, titre en pause), reprise au survol ou en musique ; à valider par Hugo
- 2026-12-23 : flou réglable dessiné dans un petit canvas (écran filmé à 15 images/s) au lieu d'un `backdrop-filter` ; deuxième exception à « transform/opacity » avec l'onde et le visualiseur du dock ; à valider par Hugo
- 2026-12-21 : fenêtre épinglée (« Rester ouvert ») filtrée dans `hideWindow` par une liste de raisons autorisées plutôt qu'à chaque appel (une vingtaine d'endroits cachent Photon) ; demande d'un ami de Hugo (Photon en permanence sur son 2e écran)
- 2026-12-20 : visualiseur du dock Obsidienne piloté par le niveau de crête déjà relevé pour l'onde (meter.cs), forme des bandes calculée (`spectrum`, src/shared/wave.ts) : pas de capture audio ni de FFT (rien de plus à installer, ~0,7 % de CPU) ; faux signal si l'onde est décochée
- 2026-12-20 : Goutte et Horizon : la musique vit dans l'îlot (paroles, titre, pochette) et le widget musique de la barre s'efface pendant la lecture, au lieu de coller deux capsules (remplace la goutte en deux moitiés du 2026-12)
- 2026-12-20 : compagnon V0 sur l'écran principal seulement, un calque plein écran, lecture des fenêtres par interrogation (250 ms, 33 ms quand une fenêtre bouge) ; un calque par écran et SetWinEventHook plus tard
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
- 2026-12-20 : fond clair détecté par la luminance moyenne du fond derrière la fenêtre (seuil 0,6, `data-backdrop` sur la racine) ; Obsidienne et Horizon gardent un verre fumé en `multiply`, Goutte passe au texte sombre avec un accent bleu fixe (les accents du thème sont trop clairs sur ce verre). Une couleur du verre choisie par l'utilisateur garde le mélange normal.
- 2026-12-20 : widgets du dock restylés en CSS seulement (dock.css), sans toucher aux composants Bar* : la grille 2 lignes ne s'applique qu'aux widgets avec libellé.
- 2026-12-21 : le compagnon de `compagnon-planche` (V0 à V5, fait sur l'autre PC) remplace le V0 fait ici sur la branche `companion` (src/main/companion.ts, shared/companion.ts, body.ts supprimés) : il va plus loin et était déjà validé jusqu'au V4. Réglages `companion` repris de sa version (taille `small|medium|large` ; l'ancienne valeur `s|m|l` retombe sur Moyen, pas de migration).
- 2026-12-21 : capsule musique fusionnée (Goutte, Horizon) à largeur fixe seulement avec des paroles (lrclib.net n'en a pas pour tous les morceaux) ; sans paroles, elle suit le titre.
- 2026-12-21 : réglages filtrés dans le DOM (attribut hidden posé par section et par ligne) plutôt qu'un registre des réglages (zéro duplication, toute nouvelle ligne est trouvable ; mots-clés en data-keywords pour les synonymes).
- 2026-12-21 : config exportée = réglages + thèmes + profils en un seul JSON (`photon: 'config'`), sans les données des widgets (notes, to-do… de data/) ni images/polices ; importer une config remplace tout, anciens profils renommés en .deleted (pas effacés) ; jeton du point d'entrée local jamais exporté, celui du PC gardé à l'import. Profil exporté = fichier de profil brut (parseProfile fait les migrations à l'import), importé sous un nouvel id sans thème attaché.

## Journal

2026-12-26 : compagnon V7 (skins compris) fusionné dans main → version 1.10.0 (installateur, release GitHub)
2026-12-26 : skins du compagnon (skins.ts, SkinPicker.svelte, réglage skin) et balade limitée aux fenêtres proches ; 816 tests, essayé en instance isolée → avis de Hugo, puis commit et fusion
2026-12-26 : compagnon V7, suite : jeux (play.ts, jeu du chat), réactions (reactions.ts), effets (fx.ts), tenues selon l'app, danse refaite ; 813 tests, essayé en instance isolée, danse pas plus coûteuse que l'ancienne → avis de Hugo, puis commit et fusion
2026-12-26 : compagnon V7 codé sur `compagnon-vivant` (draw.ts, outfit.ts, behavior.ts, companion/life.ts, Bubble.svelte), 801 tests, essayé dans une instance isolée (balade, phrase spontanée, réponse, accessoires), pas de surcoût mesuré au repos → choix de la matière et essai par Hugo
2026-12-26 : compagnon V6 installé dans le Photon de Hugo, validé, fusionné dans main → version 1.10.0 (installateur, release GitHub)
2026-12-25 : compagnon V6 codé sur la branche `assistant` (claude.ts, companion/guide.ts, companion/memory.ts, Guide.svelte) → essai par Hugo sur FL Studio, puis fusion et 1.10.0
2026-12-25 : `perf` et « Ma journée » vérifiés puis fusionnés dans main (766 tests, chaque outil natif essayé, widget testé de bout en bout contre un faux Cap : connexion, cases, panne, hors ligne, déconnexion), 21 worktrees fusionnées supprimées → reste la 1.10.0 et la mise à jour par l'installateur.

2026-12-23 : performances, 4 agents fusionnés dans `perf` (frames.ts, PhotonTools.exe, calques du compagnon endormis, dock et visualiseur, flou réglable, page à l'arrêt cachée), 753 tests → reste l'essai de Hugo, PERF jamais mesuré, barre des tâches remplacée et mise à jour par l'installateur non testées.

2026-12-21 : import / export de profil et de config (src/main/backup.ts boîtes de dialogue, data.ts exportConfig/importConfig/importProfile, BackupSettings.svelte, 2 tests) → version 1.9.0 publiée (release GitHub) ; reste à l'essayer à la main.

2026-12-21 : réglages rangés en 6 rubriques (onglets, data-cat sur chaque section) + recherche (search.ts, accents ignorés, débuts de mots, mots-clés par section) ; 1.7.2 corrige Rester ouvert grisé en plein écran → 1.8.0 publiée.

- 2026-12-21 : réglage « Rester ouvert » (`settings.pinned`, mode fenêtre) : seuls raccourci, Alt+F4, pipette et enregistrement cachent la fenêtre, affichée au démarrage ; testé sur instance isolée → release GitHub v1.7.1 (installateur construit dans `dist/v1.7.1`, `dist/win-unpacked` verrouillé par le Photon de Hugo).
- 2026-12-21 : README refait pour GitHub : badges, 10 captures en WebP dans `docs/images/` (3 profils, bascule animée, barre de commande, mode édition, menu Ajouter, catalogue, réglages) prises sur un profil de démo isolé ; tableau des widgets dédoublonné (71, tiré des manifests), blocs de code de l'Îlot et des plugins réparés + captures du compagnon et des 3 looks du dock (faux monde et faux morceau injectés côté main) → poussé.
- 2026-12-21 : compagnon « pas connecté » = Claude Code de Windows (`~/.local/bin/claude.exe`) dont la session OAuth a expiré, pas un bug de Photon → Hugo se reconnecte (`claude`, `/login`) ; message d'erreur plus clair à faire.
- 2026-12-21 : bulle du compagnon fermée par un clic ailleurs (sauf accord en attente) ; `compagnon-v5` fusionné dans main, tag v1.7.0 et release GitHub → tester le V5 en vrai.
- 2026-12-21 : fusion de `origin/compagnon-planche` (compagnon V0 à V5 + connexion Google de la musique) sur `compagnon-v5` ; conflits résolus dans model, api, index, ipc, backdrop (capture du compagnon + verre de l'îlot), notify, clipboard (`isPrivate` ajouté), Réglages (une seule section Compagnon) ; CHANGELOG 1.7.0 réécrit → Hugo teste le compagnon, puis main et release.
- 2026-12-20 : retouches de la maquette « Dock Photon » vérifiées et finies (widgets, couleurs `--island-deep-*`, lecteur Obsidienne, Goutte coupée à sa case, Horizon en fondu, fond clair) ; corrigés : formatage, carte du survol sur fond clair, grille de Réseau/Pomodoro, ordre des widgets Horizon ; `brightness` testée dans src/shared/glass.ts → Hugo teste, puis push et release 1.7.0.
- 2026-12-20 : version 1.7.0 (fusion de `island-dock` et `companion` dans main, dist installé chez Hugo) → Hugo teste le compagnon et le dock v2, puis tag v1.7.0 et release GitHub.
- 2026-12-20 : dock v2 (design « Dock Photon 2 ») : DockViz.svelte, lecteur Obsidienne restylé, carte du survol en verre du dock, auto-masquage plus doux, verre Goutte/Horizon réparé, îlot fusionné Goutte/Horizon, pochette de l'îlot en 80 px, noms d'exe avec « ! » acceptés, dev:test ne ré-affiche plus la barre de Windows → tester sur la vraie musique, puis 1.7.0.
- 2026-12-20 : compagnon V0 (branche `companion` : windows.cs, main/companion.ts, renderer/companion/ body+draw+emotions, Réglages › Compagnon, 9 tests) ; vu posé sur une fenêtre et lancé à la souris, ~0,2 % CPU au repos → Hugo teste (saut vers la fenêtre active, menu clic droit), puis 1.7.0.
- 2026-12-20 : version 1.6.0 (fusion de integration dans main, tag v1.6.0, dist installé chez Hugo) → branche de l'assistant.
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
