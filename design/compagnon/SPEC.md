# Photon : le compagnon (spec)

13 décembre 2026 · copie de la Claude Doc https://claude.ai/artifact/QatNAHpUrvCkonawtQd3Uh

## Résumé

Le compagnon est un petit personnage de lumière qui vit sur le bureau Windows, en dehors de la fenêtre de Photon : il se pose sur les fenêtres, les suit, réagit, parle dans une bulle et fait ce qu'on lui demande grâce à l'agent Claude déjà présent dans Photon.

Il est construit dans Photon, pas à côté, parce que les morceaux difficiles existent déjà : l'agent Claude avec validation des actions (`src/main/claude.ts`), une fenêtre transparente qui laisse passer la souris (`src/main/toast.ts`), les outils natifs C# (`src/main/native.ts`), la détection du plein écran (`src/main/screens.cs`, `focus.ts`) et les commandes de la barre (`src/main/search/commands.ts`).

Ce qu'il n'est pas :

- un widget de la grille : il vit hors de la fenêtre de Photon, Photon caché ou non ;
- un assistant qui interrompt : il ne parle de lui-même que dans les cas listés dans Comportement ;
- un nouvel agent : il réutilise Claude Code comme la barre Claude, avec les mêmes modes et les mêmes validations ;
- un personnage connu ou imité : le design est propre à Photon.

## Expérience

L'utilisateur voit le compagnon posé sur la fenêtre active. Il l'appelle par un raccourci ou un clic, lui parle dans une bulle, et le regarde agir. Toutes les autres situations découlent de ces trois gestes.

| Situation | Ce que fait le compagnon | Étape |
| --- | --- | --- |
| Rien ne se passe | Posé sur la barre de titre de la fenêtre active, il respire, cligne des yeux et suit le curseur du regard. Après 2 min sans souris, il s'endort. | V0 |
| Une autre fenêtre devient active | Il saute ou vole jusqu'à elle, sauf si elle est trop loin ou plein écran : il reste où il est. | V0 |
| Sa fenêtre est déplacée | Il reste accroché et vacille avec l'inertie, puis se stabilise. | V0 |
| Sa fenêtre est fermée ou réduite | Il tombe, rebondit sur la fenêtre en dessous ou sur la barre des tâches. | V0 |
| Une fenêtre passe devant lui | Il se décale vers une partie visible du bord, ou change de fenêtre. | V0 |
| Un jeu ou une vidéo passe en plein écran sur son écran | Il disparaît en fondu et revient à la sortie du plein écran. | V0 |
| L'utilisateur l'attrape à la souris | Il se laisse porter, puis tombe ou est lancé à la vitesse du geste. | V0 |
| Raccourci ou clic sur lui | Il vient près du curseur et ouvre sa bulle avec un champ de saisie. | V1 |
| Une demande est envoyée | Il réfléchit (animation), répond dans la bulle mot par mot, puis prend l'émotion qui convient. | V1 |
| Claude veut agir sur le PC | La bulle montre l'action en clair avec Accepter et Refuser, comme la barre Claude. | V1 |
| « Montre-moi où c'est » | Il vole jusqu'à la fenêtre ou à l'élément concerné et le désigne. | V2 |
| Une notification de Photon arrive | Il peut l'annoncer dans sa bulle au lieu de la carte en bas à droite (réglage). | V3 |
| Clic droit sur lui | Menu : Dormir, Se cacher 1 h, Réglages au V0 ; Parler et Nouvelle conversation arrivent avec la bulle au V1. | V0 |

## Personnage

Le compagnon est une boule de lumière, un photon, de 40 px de diamètre à 100 % d'échelle Windows, avec deux yeux. Une forme simple est plus facile à rendre vivante qu'un humanoïde : pas de cycle de marche à dessiner, tout passe par la déformation, les yeux et la lumière.

**Rendu.** Dessiné en canvas 2D dans la fenêtre du compagnon, sans dépendance. Le corps est un disque déformé (étirement et écrasement selon la vitesse), avec un halo et une traînée courte en mouvement. La couleur suit `--accent` du thème actif ; les yeux prennent `--on-accent`.

**Animation procédurale.** Aucune image clé dessinée à la main : des ressorts amortis pilotent la position, l'échelle, l'étirement, l'ouverture des yeux et la direction du regard. Les paramètres vivent dans un seul fichier pour être réglés à l'œil.

| Émotion | Corps | Yeux | Lumière |
| --- | --- | --- | --- |
| Neutre | Respiration lente, échelle 0,97 à 1,03 | Ouverts, clignent toutes les 3 à 7 s | Halo stable |
| Content | Petit saut, étirement vertical | Arcs fermés vers le haut | Halo plus fort 1 s |
| Réfléchit | Tourne lentement sur lui-même | Regardent en haut, de côté | Pulsation régulière |
| Surpris | Écrasement bref puis grossit | Grands ouverts | Éclair bref |
| Inquiet (action à valider) | Léger tremblement | Vers la bulle | Teinte vers orange |
| Endormi | Posé, aplati, respiration lente | Fermés | Halo faible, petits « z » |
| Erreur | Retombe, s'aplatit | Fermés en croix 1 s | Teinte vers rouge |

**Mouvement réduit.** Si le réglage `reduceMotion` de Photon est actif : pas de traînée, pas de rebonds, déplacements en fondu plutôt qu'en vol.

## Le monde des fenêtres

Le compagnon marche sur les bords visibles du haut des fenêtres. Un outil natif C# donne la liste des fenêtres dans l'ordre d'affichage ; le processus principal en tire des plateformes, en retirant les morceaux cachés par les fenêtres du dessus.

**Outil natif `src/main/windows.cs`** (classe `Photon.Windows`, lancé par `nativeTool` comme `screens.cs`) :

- `list <pid de Photon>` : fenêtres de premier niveau, de la plus haute à la plus basse, en JSON : handle, pid, titre, classe, rectangle visible (`DwmGetWindowAttribute` avec `DWMWA_EXTENDED_FRAME_BOUNDS`, sans l'ombre invisible), réduite ou agrandie, écran.
- `foreground` : handle de la fenêtre active.
- Mêmes filtres que `screens.cs` : fenêtres visibles, non masquées par Windows (`DWMWA_CLOAKED`), ni `WS_EX_TOOLWINDOW` ni `WS_EX_TRANSPARENT`, hors bureau et barres des tâches, hors fenêtres de Photon.
- Coordonnées en pixels physiques ; le processus principal les convertit en pixels Electron écran par écran.

**Fréquence.** `list` toutes les 250 ms au repos, toutes les 33 ms tant que la fenêtre sous le compagnon bouge, et toutes les 1 s quand il dort ou est caché : il doit voir un plein écran qui commence ou finit, et sa fenêtre qui bouge ou se ferme pendant son sommeil. L'outil répond en moins de 1 ms (mesuré au V0).

**Plateformes.** Pour chaque fenêtre, le bord du haut est un segment `[gauche, droite]` à la hauteur `haut`. On en retire les parties couvertes par une fenêtre plus haute dans l'ordre d'affichage. Restent des segments visibles, chacun lié à sa fenêtre pour la suivre quand elle bouge.

- **Sol** : le haut de la barre des tâches (bas de la zone de travail) de chaque écran.
- **Fenêtre agrandie** : son bord est en haut de l'écran, donc pas une plateforme ; le compagnon reste sur le sol.
- **Segment trop court** (moins de 2 diamètres) : ignoré.
- **Plein écran** : réutilise l'outil de `screens.ts` (`busy`). Un écran occupé n'a plus de plateformes et le compagnon s'y cache.

**Plusieurs écrans.** Chaque écran a son propre calque. Le compagnon appartient à un seul calque à la fois ; quand il passe d'un écran à l'autre, son état passe au calque voisin. La conversion des coordonnées se fait par écran pour gérer des échelles différentes (100 %, 150 %…).

## Comportement

Le compagnon a deux machines à états indépendantes : le corps (où il est, comment il bouge) et la bulle (la conversation). Il peut donc voler vers une fenêtre pendant qu'il parle.

![Machines à états du corps (6 états) et de la bulle (5 états)](spec/comportement.png)

Caché et Attrapé interrompent le corps depuis n'importe quel état ; à la fin, le corps repart de Posé ou de Chute.

**Physique.** Gravité de 2 400 px/s², rebond de 0,3, frottement au sol. Un saut suit un arc vers la cible, 160 px de haut au plus. Au-delà de 600 px ou vers un autre écran, il vole sur une courbe à 900 px/s environ. Ces valeurs sont des points de départ, réglés à l'œil au V0.

**Accrochage.** Posé, il garde sa position par rapport au bord gauche de sa fenêtre. Quand elle bouge, un ressort amorti le ramène à sa place : il traîne un peu derrière et vacille.

**Choix de la plateforme.** La fenêtre active si son bord est visible ; sinon la plateforme visible la plus proche ; sinon le sol.

**Souris.** Le calque laisse passer tous les clics, sauf sur le corps du compagnon et sur sa bulle. L'interface signale quand la souris entre ou sort de ces zones, comme `toast:hover` pour les notifications.

**Discrétion.** Il ne parle de lui-même que dans trois cas : une action attend son accord, une réponse finit alors que la bulle est fermée, ou une notification de Photon arrive et le réglage Annoncer est actif. Jamais en plein écran ni en « Ne pas déranger » (`quietState` dans `focus.ts`).

## Parole

Le compagnon parle dans une bulle de verre accrochée à lui. Elle sert à la fois de champ de saisie, de zone de réponse et de carte de validation, et reprend le fonctionnement de la barre Claude.

**Bulle.** Verre de Photon (`--glass-filter-menu`, `--glass-rim`), coins `--radius-bubble`, une pointe vers le compagnon. Elle s'ouvre du côté qui a le plus de place sur l'écran. Largeur 360 px au plus, hauteur 50 % de l'écran au plus, puis défilement.

**Clavier.** Le calque ne prend jamais le clavier, comme la fenêtre des notifications. À l'ouverture de la bulle, il devient activable et prend le focus ; à sa fermeture, il redevient inactivable et rend le focus à la fenêtre d'avant. Entrée envoie, Maj+Entrée va à la ligne, Échap ferme.

**Pièces jointes.** Une capture collée passe par `claudeImage` ; un fichier lâché sur le compagnon devient un fichier joint (`validFiles`).

**Réponse.** Le texte arrive mot par mot et s'affiche avec le rendu Markdown du widget Claude (`src/renderer/widgets/claude/Markdown.svelte`). Pendant les outils, la bulle montre le statut déjà calculé par `claude.ts` (« Lecture de… », « Commande en cours… »). Un lien « Ouvrir dans Photon » reprend la conversation dans la barre Claude.

**Fermeture.** La bulle se ferme 8 s après la fin de la réponse si la souris n'est pas dessus. Un clic ailleurs la ferme aussi, sauf si une action attend ton accord. Un clic sur le compagnon la rouvre sur la même conversation. « Nouvelle conversation » est dans le menu du clic droit.

**Conversation.** Le compagnon a sa propre conversation courante, enregistrée dans le même historique que la barre Claude, marquée de sa source pour la reprendre d'un côté ou de l'autre.

**Validations.** Une action à valider remplace le contenu de la bulle par la carte de `describeAction` : titre, détail complet, Accepter, Refuser. Le compagnon prend l'émotion Inquiet. Plusieurs actions en attente s'affichent une par une, comme dans la barre.

**Modes.** Un petit sélecteur Question / Agent / Bypass dans la bulle. Bypass demande une confirmation, met un halo rouge sur la bulle et ne dure que la session : au lancement suivant, le compagnon reprend le mode des réglages (Question ou Agent, jamais Bypass).

## Mode prof

Il apprend une app en montrant, pas en expliquant (V6, `src/main/companion/guide.ts`, `src/renderer/companion/Guide.svelte`).

**Départ.** Le chapeau de diplômé dans la bulle joint l'écran à la question ; ou Claude le décide seul (« comment je… », « où est… »).

**Une étape** (outil `etape`) : une seule action, faite par l'utilisateur. Titre, phrase, raccourci dans la bulle ; à l'écran, un contour et une étiquette autour de l'élément, une flèche pour un glisser-déposer, un voile de 3 s autour. Les repères sont en pixels de la dernière capture. Le compagnon se pose à côté, sur le bon écran, et la bulle évite les repères.

**La suite.** « Suivant », ou un clic dans le repère si l'étape est un simple clic (revenir à la bulle fermerait le menu ouvert). Photon envoie une capture neuve, sans le compagnon ni ses repères ; Claude vérifie, passe à la suite ou corrige. Une question posée en plein guide revient dans la même étape.

**Fin.** `fin_etapes`, « Arrêter », ou une autre conversation. Un clic ailleurs ne ferme pas la bulle pendant un guide.

## Mémoire

L'outil `memoire` retient ou oublie des phrases courtes sur l'utilisateur (60 de 200 caractères au plus, `data/companion-memory.json`), données à Claude avec ses consignes. Relues et modifiables dans Réglages › Compagnon › Mémoire.

## Actions

Le compagnon agit par trois familles d'outils données à Claude Code. Les outils propres à Photon passent avant PowerShell : ils sont plus sûrs, plus rapides et se décrivent mieux à valider.

**Serveur MCP de Photon.** Le processus principal ouvre un serveur MCP HTTP sur `127.0.0.1`, sur un port libre, avec un jeton tiré au hasard à chaque lancement de Photon. `claude.ts` le passe à Claude Code par `--mcp-config` (chaîne JSON), à côté de `--strict-mcp-config` déjà présent : seul ce serveur est chargé. Le serveur n'existe que pendant que Photon tourne et refuse toute requête sans le jeton.

| Outil | Ce qu'il fait | Accord demandé | Étape |
| --- | --- | --- | --- |
| Lecture (`Read`, `Glob`, `Grep`), recherche web (`WebSearch`) | Déjà dans `claude.ts` | Jamais | V1 |
| `fenetres` | Liste les fenêtres ouvertes : titre, app, écran | Jamais | V2 |
| `aller_vers` | Le compagnon vole jusqu'à une fenêtre ou un point de l'écran | Jamais | V2 |
| `montrer` | Il désigne un point ou une zone, avec un halo autour | Jamais | V2 |
| `emotion` | Il prend une émotion de la liste du Personnage | Jamais | V2 |
| `commande` | Lance une commande de `COMMANDS` (`search/commands.ts`) par son id | Si `confirm` vaut vrai (veille, arrêt…) | V2 |
| `ouvrir` | Ouvre une app, un fichier ou un site trouvé par la recherche de la barre | Non pour une app, oui pour un fichier exécutable | V2 |
| `musique` | Lecture, pause, suivant, précédent (`music.ts`) | Jamais | V2 |
| `pomodoro`, `profil` | Démarre ou arrête le pomodoro, change de profil | Jamais | V2 |
| `etape`, `fin_etapes`, `memoire` | Mode prof et mémoire | Jamais | V6 |
| `Edit`, `Write`, `PowerShell`, `WebFetch` | Déjà dans `claude.ts`, mode Agent seulement | Toujours | V1 |

**Modes.** En mode Question, le compagnon a les outils « Jamais » de la table : il peut bouger, montrer et lire, mais rien lancer. En mode Agent, il a tout ; chaque outil marqué « oui » passe par la carte de validation.

**Consignes de Claude.** Une consigne propre au compagnon s'ajoute à `BASE_PROMPT` : réponses de 3 phrases au plus dans la bulle, préférer les outils de Photon à PowerShell, se déplacer vers ce dont il parle avec `aller_vers` ou `montrer`.

**Notes et to-do.** Ajouter une note ou une tâche depuis le compagnon demande d'écrire dans les données partagées des widgets depuis le processus principal. C'est à vérifier dans `data.ts` avant de l'inscrire au V2.

## Architecture

Le compagnon ajoute une fenêtre transparente par écran, pilotée par trois modules du processus principal. Comme le reste de Photon, son interface ne touche Windows et Claude que par un pont défini dans `src/shared/api.ts`.

![Architecture : processus principal, pont, calque](spec/architecture.png)

La physique et le dessin tournent dans le calque, image par image ; le processus principal ne lui envoie que le monde (plateformes), l'état de la bulle et les gestes demandés par Claude.

| Fichier | Rôle | Nouveau ou modifié |
| --- | --- | --- |
| `src/main/windows.cs`, `src/main/windows.ts` | Outil natif des fenêtres et son lanceur (`nativeTool`) | Nouveau |
| `src/main/companion/world.ts` | Interroge `windows.ts`, calcule les plateformes visibles, envoie `companion:world` | Nouveau |
| `src/main/companion/window.ts` | Crée les calques (transparents, toujours devant, inactivables), gère souris, clavier et passage d'un écran à l'autre | Nouveau |
| `src/main/companion/brain.ts` | Conversation du compagnon, état de la bulle, raccourci, discrétion | Nouveau |
| `src/main/mcp.ts` | Serveur MCP local : outils de Photon et gestes du compagnon | Nouveau |
| `src/main/claude.ts` | `ask` reçoit des options : source, consigne en plus, `--mcp-config`, outils autorisés ; une conversation courante par source | Modifié |
| `src/main/index.ts` | Démarre le compagnon 5 s après le lancement | Modifié |
| `src/preload/companion.ts` | Pont `window.companion`, rien d'autre | Nouveau |
| `src/renderer/companion.html`, `src/renderer/companion/` | `main.ts`, `Companion.svelte`, `behavior.ts`, `physics.ts`, `springs.ts`, `draw.ts`, `Bubble.svelte` | Nouveau |
| `src/shared/api.ts` | Types `CompanionApi`, `CompanionWorld`, `Platform`, `CompanionBubble`, `CompanionGesture` | Modifié |
| `src/shared/model.ts` | Champ `companion` des réglages, optionnel | Modifié |
| `electron.vite.config.ts` | Entrées `companion` du preload et de l'interface | Modifié |

**Canaux.** Du processus principal vers le calque : `companion:world` (plateformes de l'écran), `companion:look` (accent, `reduceMotion`), `companion:bubble` (messages, statut, validation), `companion:gesture` (aller vers, montrer, émotion), `companion:summon` (raccourci). Du calque vers le processus principal : `companion:hover`, `companion:focus`, `companion:ask`, `companion:approve`, `companion:handoff` (il sort de l'écran), `companion:menu`. Comme pour les notifications, chaque canal vérifie que l'envoi vient bien du calque.

**Tests.** Calcul des plateformes et de l'occlusion, choix de la plateforme, ressorts et physique, analyse du JSON de `windows.cs`, refus du serveur MCP sans jeton : tout cela se teste sans Windows, à côté des autres `*.test.ts`.

## Réglages, données et performances

Le compagnon a sa rubrique Réglages › Compagnon et un seul champ nouveau dans `settings.json`, optionnel, avec ses valeurs par défaut dans `parseSettings` (`src/shared/model.ts`) : un profil ou des réglages d'avant le compagnon restent valides, sans étape de `MIGRATIONS`.

| Réglage | Valeurs | Par défaut |
| --- | --- | --- |
| Activé | oui, non | oui |
| Raccourci pour lui parler | liste fermée comme `SHORTCUTS`, proposée : `Super+Alt+C`, `Ctrl+Alt+C`, aucun | `Super+Alt+C` |
| Taille | petit 32 px, moyen 40 px, grand 56 px | moyen |
| Bavardage | silencieux (ne parle que si on lui parle), normal | normal |
| Annoncer les notifications de Photon | oui, non | non |
| Mode du compagnon | Question, Agent | Question |

**Données.** La position n'est pas enregistrée : au lancement, il apparaît sur la fenêtre active. Sa conversation vit dans l'historique de la barre Claude (`claude/conversations.json`), marquée de sa source. Le mode revient à Question à chaque lancement, comme la barre.

**Démarrage.** Les calques sont créés cachés 5 s après le lancement (comme l'outil des écrans) : l'ouverture de Photon reste instantanée.

**Budget de performances.**

- En mouvement : 60 images/s, dessin limité au rectangle du compagnon et de sa bulle.
- Au repos : 15 images/s au plus pour la respiration (rien n'est redessiné sous 0,08 px), 30 le temps d'un clignement ou d'un regard.
- Danse : 30 images/s, 60 pour la vrille du drop et le casque qui tombe ou s'envole.
- Endormi ou caché : aucune image (pose figée), `list` ralenti à 1 s.
- Calques sans le corps : cachés et ralentis, réveillés dès que le corps quitte sa place.
- Le coût suit le nombre d'images, pas la taille de la fenêtre (mesuré : 256×256 = plein écran).
- Cible à mesurer au V0 : moins de 1 % de processeur au repos, aucune image perdue en déplaçant une fenêtre.

**Exigences de Photon.** Animations sur `transform` et `opacity` pour la bulle ; couleurs, rayons et durées par les tokens de `tokens.css` ; textes en français ; `contextIsolation` et `sandbox` actifs dans le calque.

## Étapes

Quatre versions, chacune utilisable seule. Le V0 n'a pas encore d'IA : il valide le calque, le monde des fenêtres et les performances, là où sont les vrais risques.

![Étapes : 4 versions, un critère de fin chacune](spec/etapes.png)

Chaque étape se termine avec `npm run typecheck`, `npm run lint` et `npm test` au vert, comme tout commit de Photon.

**V0 · Il vit**

- [x] `windows.cs` et `windows.ts` : commande `list`, tests de l'analyse du JSON
- [x] `world.ts` : plateformes visibles, sol, écrans en plein écran, tests
- [x] Calques par écran, souris qui passe au travers sauf sur le compagnon
- [x] Ressorts, physique et machine à états du corps
- [x] Dessin du corps, des yeux et des émotions
- [x] Menu du clic droit, réglages Activé et Taille
- [x] Mesure du processeur et des images perdues (0,5 à 0,7 % de processeur, 559 images et 0 perdue en déplaçant sa fenêtre)
- [x] Compagnon décrit dans ce dépôt (design/compagnon/SPEC.md) plutôt que dans le design doc

**V1 · Il répond**

- [x] `claude.ts` : options de `ask`, une conversation courante par source
- [x] Bulle : saisie, focus, réponse mot par mot, fermeture
- [x] Cartes de validation dans la bulle
- [x] Raccourci et réglage Mode

**V2 · Il agit**

- [x] `mcp.ts` : serveur local, jeton, refus sans jeton (test)
- [x] Outils `fenetres`, `commande`, `ouvrir`, `musique`, `pomodoro`, `profil`
- [x] Gestes `aller_vers`, `montrer`, `emotion`
- [x] Consigne propre au compagnon

**V3 · Il prévient**

- [x] Annonce des notifications de Photon dans la bulle
- [x] Réglage Bavardage
- [x] Revue visuelle avec le Photon Design System

**V4 · Il aide** (hors spec d'origine, demandé après le V3)

- [x] Capture de la fenêtre ou de l'écran, lue par Claude (`capture`)
- [x] Presse-papier lu et écrit, contenus privés refusés (`presse_papier`)
- [x] To-do, notes, rappels datés, agenda, météo, dépôts Git (`taches`, `note`, `rappel`, `rappels`, `agenda`, `meteo`, `depots`)
- [x] Système, processus, températures, ports ; fermer un processus ou un port avec accord, mode Agent (`systeme`, `processus`, `temperatures`, `ports`, `fermer_processus`, `fermer_port`)
- [x] Brief du matin, une fois par jour (réglage Brief du matin)
- [x] Réponses condensées (2 phrases) et visuels dans la bulle : bloc ```visuel (barres, jauges, courbe, chiffres)

**V5 · Il vibe** (mode concert, demandé après le V4)

- [ ] Casque quand la musique de Photon joue (lecteurs web, Spotify relu toutes les 5 s), gardé endormi
- [ ] Oreille : son du PC (loopback Windows, calque du corps seul) analysé sur place, rien enregistré
- [ ] Danse sur le beat, aura spectre, notes, drop (vrille, onde de choc, bords lumineux)
- [ ] Humeur du morceau : calme, groove, fou (saut vers une fenêtre voisine au plus toutes les 20 s)
- [ ] Mode écoute : micro en permanence (menu du clic droit ou Réglages), danse si battements réguliers
- [ ] Plus tard : karaoké (paroles synchronisées), vinyle de la pochette, geste de DJ

**V6 · Il apprend** (demandé après le V5)

- [x] Processus prélancé et gardé ouvert, modèle rapide
- [x] Mode prof : étapes et repères à l'écran, vérification par capture, clic reconnu
- [x] Recherche web en mode Question
- [x] Mémoire, relue dans les réglages
- [x] Essai par Hugo dans son Photon (26/12)

**V7 · Il vit** (demandé après le V6)

- [x] Corps de verre, ombre et lueur au sol, yeux avec reflet, joues (`draw.ts`)
- [x] Un accessoire par situation, un seul à la fois : toque, loupe, bonnet (`outfit.ts`)
- [x] Bulle à la couleur du thème, pastille des modes, trois points de réflexion
- [x] Vie libre (`behavior.ts`, réglage `roam`) : marche, visite d'une fenêtre à moins de 450 px (même sur l'écran voisin, jamais au sol ni en plein écran) puis retour sur la fenêtre active, étirement, petit saut, caresse. Immobile si la souris est proche, s'il a été posé à la main, si la bulle est ouverte ou en mouvement réduit
- [x] Parole spontanée (`src/main/companion/life.ts`, réglage `talk`) : au moins 45 min entre deux phrases (« Parfois ») ou 15 min (« Souvent »), doublé à chaque phrase ignorée. Écrite par un Claude léger à part, sans outil ni historique. Part chez Claude : le nom de l'app active, le moment, la mémoire du compagnon. Jamais un titre de fenêtre ni une image
- [x] Quatre matières au choix, réglage `material` : verre (défaut), lumière, bonbon, classique (le dessin d'avant)
- [x] Jeux de souris (`play.ts`, `behavior.ts`) : câlin, tournis, sursaut, salto, jeu du chat
- [x] Réactions sans phrase (`src/main/companion/reactions.ts`) : tâche ou habitude cochée, image copiée, secteur ; mots doux reconnus sur place (`reactionTo`)
- [x] Tenue selon l'app (lunettes, béret), calme pendant un pomodoro. Le nom de l'app reste sur le PC
- [x] Danse : figures de 8 battements, horloge recalée sur chaque battement reconnu (`dance.ts`)
- [ ] Essai par Hugo dans son Photon
- [x] Skins (`skins.ts`, réglage `skin`) : boule, chat, lapin, fantôme, flamme, robot. Un skin = un contour fermé (`traceSkin`) que la matière remplit, plus ce qui est derrière, devant et le museau. Ajouter un skin : une entrée dans `COMPANION_SKINS` et son dessin dans `skins.ts`

## Questions ouvertes et risques

Le plus gros risque est le coût d'un calque transparent par écran ; le V0 sert à le mesurer avant d'aller plus loin.

| Sujet | Risque ou question | Piste |
| --- | --- | --- |
| Calques plein écran | Coût graphique d'une fenêtre transparente par écran, surtout en 4K | Mesurer au V0 ; sinon une petite fenêtre qui suit le compagnon, au risque de saccades en la déplaçant |
| Lecture des fenêtres | `list` toutes les 33 ms peut coûter, et rater un déplacement très rapide | Plus tard, un outil natif qui écoute les événements de Windows (`SetWinEventHook`) au lieu d'interroger ; il demande un fonctionnement en flux que `nativeTool` n'a pas |
| Un seul Claude à la fois | `claude.ts` ne lance qu'une réponse à la fois : la barre et le compagnon s'attendent | Accepté au V1 ; le compagnon dit « Je réponds déjà dans Photon » |
| Délai de réponse | Réglé au V6 : processus prélancé à l'ouverture de la bulle et gardé 3 min | Environ 400 Mo de mémoire pendant ce temps |
| Photon ouvert en plein écran | Le compagnon reste-t-il visible par-dessus le panneau ? | Proposition : oui, posé sur le bas du panneau |
| Raccourci | `Super+Alt+C` n'est peut-être pas libre sur tous les PC | Vérifier sur Windows 11 ; `registerShortcut` signale déjà un raccourci pris |
| Bureaux virtuels | Les fenêtres des autres bureaux sont masquées par Windows (`DWMWA_CLOAKED`) | Déjà filtrées ; vérifier au V0 |
| Nom | Le compagnon a-t-il un nom à lui, ou s'appelle-t-il Photon ? | À décider avant le V1 (il se présente dans ses réponses) |
| Voix | Parler et l'entendre répondre | Hors de cette spec, après le V3 |
