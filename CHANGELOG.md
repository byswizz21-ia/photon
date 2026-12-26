# Mises à jour

## Prochaine version

### Nouveau

- **Ma journée** : ta journée de Cap (l'app d'organisation) dans un widget. En petit : la section en cours, la suivante et les habitudes. En grand : tout l'emploi du temps, les tâches, le texte des sections libres et les habitudes avec leur % du mois et leur série. Cocher une tâche ou une habitude la coche aussi dans Cap. Hors ligne, la dernière journée reste affichée, en lecture seule. On se connecte une fois dans le widget : le mot de passe n'est jamais gardé, la session est chiffrée par Windows et ne part dans aucun export.
- **Compagnon prof** : clique sur le chapeau de diplômé dans sa bulle (ou demande « montre-moi comment… ») et il te guide sur ton écran, étape par étape. Il entoure le bouton à utiliser, trace une flèche pour un glisser-déposer et affiche les touches à faire. Un clic au bon endroit ou « Suivant » : il regarde ton écran, vérifie, puis montre la suite ou te dit quoi corriger. Tu peux lui poser une question en plein guide.
- **Compagnon avec mémoire** : il retient ce que tu lui dis de durable (projets, logiciels, goûts) d'une conversation à l'autre. Tout se relit, se corrige et s'efface dans Réglages › Compagnon › Mémoire.
- **Compagnon plus vivant** : quand tu ne l'utilises pas, il se promène sur le haut de ta fenêtre, saute de temps en temps sur une fenêtre toute proche, s'étire, regarde autour. Passe la souris sur lui : il rougit. Réglages › Compagnon › Se balader.
- **Compagnon qui parle de lui-même** : de temps en temps, il réagit à l'app que tu viens d'ouvrir, à ton retour, à une longue session ou à l'heure tardive. « Répondre » ouvre la conversation, « Pas maintenant » le fait taire 2 h. Il se tait en appel, en plein écran, en Ne pas déranger, et s'espace si tu l'ignores. Réglages › Compagnon › Parler de lui-même (Jamais, Parfois, Souvent). Seul le nom de l'app est envoyé à Claude (avec sa mémoire), jamais un titre de fenêtre ni une image.
- **Skins du compagnon** : Boule, Chat, Lapin, Fantôme, Flamme ou Robot, dans Réglages › Compagnon › Skin. Chacun garde la couleur de ton thème, les quatre matières, les accessoires et la danse.
- **Jouer avec le compagnon** : caresse-le encore et encore (câlin), secoue-le ou tourne autour de lui (tournis), passe la souris à toute vitesse (sursaut), molette sur lui (salto). Clic droit : « Jouer à chat », attrape-le avant 30 s, ou « Faire un salto ».
- **Compagnon qui réagit** : content quand tu coches une tâche ou une habitude, la fête quand tout est fait. Écris-lui « merci », « coucou » ou « j'ai réussi » : il répond avec le corps avant les mots. Il te salue après une longue absence et a le tournis si tu changes d'app sans arrêt. Pendant un pomodoro, il met ses lunettes, ne parle plus et ne se balade plus.
- **Accessoires du compagnon** : lunettes dans tes apps de travail, béret dans tes apps de création, toque de diplômé en mode prof, loupe quand il cherche sur le web, bonnet de nuit quand il dort.
- **Web en mode Question** : Claude cherche sur le web sans demander, dans la bulle comme dans la barre.

### Amélioré

- **Photon bien plus léger** : il ne dessine plus à la fréquence de l'écran (240 fois par seconde sur un écran 240 Hz) mais 30 fois par seconde pour ce qui tourne en boucle, et plus du tout quand rien ne bouge. Fenêtre cachée ou couverte : à l'arrêt.
- **Dock au repos** : sans musique ni souris dessus, le logo et les titres longs finissent leur tour puis s'arrêtent. Ils repartent au survol ou avec la musique.
- **Nouvelle danse du compagnon** : il enchaîne des figures (rebond, pas chassé, hochement de tête, roulade, tour sur lui-même), avec des gestes plus amples. Il garde le tempo même quand un battement lui échappe.
- **Nouveau dessin du compagnon** : quatre matières au choix (Verre, Lumière, Bonbon, Classique ; Réglages › Compagnon › Matière), ombre et lueur sous lui, reflet dans les yeux. Sa bulle prend la couleur du thème, les modes tiennent dans une pastille, trois points s'animent quand il réfléchit.
- **Compagnon plus rapide** : il se prépare dès que sa bulle s'ouvre et reste prêt 3 minutes. Premier mot en moins d'une seconde, au lieu de 2 à 4.
- **Compagnon** : ses calques sur les autres écrans dorment tant qu'il ne bouge pas, et il danse à 30 images par seconde.
- **Flou réglable** (mode fenêtre) : même rendu, écran filmé 15 fois par seconde au lieu de 30.
- **Moins de mémoire** : les outils Windows tournent dans un petit programme à eux (`PhotonTools.exe`) au lieu d'une dizaine de PowerShell. Ceux qui ne servent pas s'arrêtent.
- **Applications lancées depuis Photon** : elles ne dépendent plus de lui, comme lancées depuis le menu Démarrer.

## 1.9.0 · 21 décembre 2026

### Nouveau

- **Importer et exporter** (Réglages › Avancé) : un profil seul, qui s'ajoute aux tiens, ou toute la config (réglages, thèmes, profils) pour la passer sur un autre PC ou la partager. Importer une config remplace tout (anciens profils gardés en `.deleted`) ; le jeton du point d'entrée local ne sort jamais du PC.

## 1.8.0 · 21 décembre 2026

### Amélioré

- **Réglages rangés** en six rubriques (Apparence, Fenêtre, Compagnon, Îlot et barre, Sons et notifs, Avancé) et **barre de recherche** : tape « transparence », « raccourci » ou « deuxième écran », seuls les réglages concernés restent. Taper au clavier quand les réglages sont ouverts écrit dans la recherche ; Échap la vide.

## 1.7.2 · 21 décembre 2026

### Corrigé

- **Rester ouvert** n'est plus grisé en plein écran : le cocher passe Photon en mode fenêtre.

## 1.7.1 · 21 décembre 2026

### Nouveau

- **Rester ouvert** (Réglages, mode fenêtre, ou menu de l'icône de la zone de notification) :
  Photon reste affiché, par exemple en permanence sur un deuxième écran. Ni Échap, ni une app, un
  lien ou un fichier ouvert ne le cachent ; seuls le raccourci et Alt+F4 le font. Il s'affiche
  aussi tout seul au démarrage de Windows.

### Amélioré

- README de GitHub refait : captures des profils, de la barre de commande, du mode édition, du
  catalogue et des réglages.

## 1.7.0 · 21 décembre 2026

### Nouveau

- **Compagnon** (Réglages › Compagnon, activé par défaut) : une petite boule de lumière qui vit sur
  le bureau. Elle se pose sur la fenêtre active, la suit, saute vers la nouvelle, se cache en plein
  écran ; attrape-la à la souris et lance-la. Trois tailles, clic droit pour la faire dormir.
  - **Il répond** : Super+Alt+C (ou un clic) ouvre sa bulle ; il répond via Claude, mot par mot,
    en mode Question ou Agent, et demande ton accord avant d'agir.
  - **Il agit** : fenêtres, commandes, apps, musique, pomodoro, profils ; il vole jusqu'à une
    fenêtre pour te montrer où est quelque chose.
  - **Il prévient** : annonce les notifications de Photon dans sa bulle (réglage Bavardage).
  - **Il aide** : capture d'écran lue par Claude, presse-papier (jamais les mots de passe), to-do,
    notes, rappels, agenda, météo, dépôts Git, système et processus ; brief du matin ; réponses
    courtes avec petits graphiques.
  - **Il vibe** : casque quand ta musique joue, danse sur le beat (son du PC analysé sur place,
    rien d'enregistré), humeur du morceau, mode écoute au micro (désactivé par défaut).
- **Dock Obsidienne** : pendant la musique, l'îlot devient un visualiseur « champ de photons »
  (49 barres lumineuses et lueurs aux couleurs de la pochette) qui bat au rythme du son. Un clic
  montre les paroles, un autre revient au visualiseur. Le lecteur s'éclaire de sa pochette (halo
  qui bat avec la musique), affiche le temps écoulé et une progression à tête lumineuse ; au
  survol, gros bouton lecture blanc.
- **Docks Goutte et Horizon** : l'îlot et le lecteur ne font plus qu'une capsule pendant la
  musique (paroles à gauche, titre, artiste et pochette à droite).
- La carte qui s'ouvre au survol de l'îlot du dock prend le verre du dock (même teinte, reflet
  et liseré que le look choisi).
- Barre et dock auto-masqués : sortie et rentrée plus douces, la barre attend un peu plus avant
  de rentrer.
- Widgets du dock au langage de la maquette : valeur avant libellé (« 4 % CPU »), icône
  d'horloge ; Obsidienne icône à gauche, Horizon grands chiffres fins. Apps ouvertes marquées
  d'un point. Couleurs de pochette plus profondes (plus de pastels laiteux).
- Fond d'écran clair : le dock le détecte. Obsidienne et Horizon gardent un verre fumé, Goutte
  passe au texte sombre.

### Corrigé

- Docks Goutte et Horizon sans couleur de verre choisie : le verre (flou, reflet, liseré)
  disparaissait.
- Dock Goutte : titre et artiste ne débordent plus sur les paroles ni sur les apps.
- Musique : la connexion Google (YouTube Music) refonctionne.
- Les règles d'îlot par app acceptent les noms d'exe avec des caractères comme « ! » (osu!.exe).

## 1.6.0 · 20 décembre 2026

### Nouveau

- **Îlot** (Réglages › Îlot, désactivé par défaut) : petite pilule toujours visible en haut de
  l'écran, façon Dynamic Island. Au repos : l'heure, le morceau en cours, le pomodoro ou un compte
  à rebours proche. Au survol, elle s'ouvre en carte : lecture, pause, suivant, minuteur et
  prochain événement de l'agenda. Un clic ouvre Photon.
  - Forme îlot flottant ou encoche collée au bord, écran principal, de la souris ou tous les
    écrans (un îlot par écran), distance du bord, contenu au repos.
  - Pendant un jeu, une visio ou une vidéo en plein écran : caché ou réduit à un point, au choix.
    Règles par app (toujours afficher, point, cacher).
  - **Pop-ups système** dans l'îlot : volume et son coupé, luminosité (portable), sortie audio
    changée, chargeur branché ou débranché, batterie faible (20 % et 10 %), Verr. Maj et Verr. Num.
    Chacun se coupe dans Réglages › Îlot.
  - **Onde musicale** : pendant la musique, le bas de la pilule ondule et bombe sur chaque coup,
    au rythme du son de l'app qui joue (sans capture audio), aux couleurs de la pochette. Plus
    marquée par défaut (force 1,5 ; les profils existants gardent la leur). Option et force dans
    Réglages › Îlot.
  - **Molette sur l'îlot = volume** du lecteur en cours (Spotify, Deezer, YT Music, SoundCloud),
    ou de Windows si rien ne joue : 2 % par cran, affiché aussitôt dans l'îlot.
  - **Dépose des fichiers sur l'îlot** depuis l'Explorateur : ils vont sur l'Étagère (l'îlot
    s'élargit en zone de dépôt, puis dit combien de fichiers sont arrivés).
  - **Détacher le lecteur** : depuis la carte de l'îlot (bouton, ou glisser la ligne du morceau
    vers le bas), le lecteur en cours se pose sur le bureau en widget épinglé. Jamais en double :
    le widget du profil est réutilisé, ou ajouté s'il n'y en a pas.
  - **Ton image ou ton GIF dans l'îlot** (Réglages › Îlot › Image de l'îlot) : logo, avatar ou
    GIF animé en petit rond à gauche de l'heure. Avec « Réduire les animations », le GIF reste figé.
  - **Îlot aux couleurs de la musique** : pendant la lecture, 4 couleurs tirées de la pochette
    dérivent lentement en taches floues derrière le texte (façon Apple Music), et le liseré, la
    lueur et l'onde en prennent le dégradé. Fondu d'un morceau à l'autre, immobile avec « Réduire
    les animations », effacé en pause. **Paroles en
    direct** : la ligne chantée remplace le titre au repos et s'affiche dans la carte ouverte.
    Réglages › Îlot › Musique dans l'îlot (paroles : comme les widgets de musique par défaut).
  - **L'îlot devient une barre** (Réglages › Îlot › Affichage : Barre) : une bande de verre sur
    tout le bord de l'écran, en haut ou en bas, de 40 à 80 px de haut. L'îlot garde tout ce qu'il
    sait faire au centre, et la barre accueille les **widgets de Photon en capsules d'une ligne** :
    Horloge, Météo, Spotify, Deezer, YT Music, SoundCloud, Système, Son, Réseau, Batteries,
    Pomodoro, Agenda et Image. Crayon au bout de la barre : ajouter, ranger en glissant, élargir
    à la poignée, retirer. **Glisse une image depuis l'Explorateur sur la barre** : elle devient
    un widget Image à l'endroit du dépôt. Un widget qui plante n'affiche son erreur que dans sa
    capsule. La barre est enregistrée dans le profil, à côté de la grille.
  - **Dock** (Réglages › Îlot › Affichage : Dock) : grande pilule de verre translucide qui flotte
    au-dessus du bord de l'écran, à la largeur de son contenu : bouton Photon (le logo fait un tour
    au survol, clic : ouvre Photon), tes apps (épinglées dans Réglages › Barre des tâches, plus
    celles qui sont ouvertes, grossies au survol), l'îlot, puis tes widgets posés à même le verre,
    sans capsule. Trois styles au choix : **Obsidienne** (verre fumé, îlot en creux), **Goutte**
    (verre clair et bombé, îlot en goutte aux couleurs de la pochette), **Horizon** (ligne de
    lumière, grands chiffres). La barre de Windows reste en place, sauf si tu la remplaces.
    Couleur et opacité du verre réglables (Réglages › Îlot). L'îlot ne répète pas ce que les
    widgets montrent déjà : avec l'Horloge, pas d'heure ; avec un lecteur, seulement les paroles.
    En musique, l'îlot du dock porte les paroles (même en « auto » quand le lecteur est dans le
    dock) avec son décor : vagues aux couleurs de la pochette (Obsidienne), îlot et lecteur fondus
    en une seule goutte (Goutte), égaliseur (Horizon).
    - Repère sous chaque app ouverte (trait), plus long et lumineux sous celle au premier plan.
    - Widgets redimensionnables dans le dock (Modifier › poignée à gauche ; double-clic : largeur
      du contenu), l'image comprise.
    - Clic droit sur une app : épingler ou détacher, nouvelle fenêtre (aussi Maj+clic ou clic
      milieu), fermer ses fenêtres. Une app avec plusieurs fenêtres affiche leur nombre en pastille.
    - **Icônes cachées** : quand Photon remplace la barre de Windows, une flèche ouvre les icônes
      des apps en arrière-plan (Wallpaper Engine, Lightshot, Discord…). Clic, clic droit et
      double-clic marchent comme dans la barre de Windows, qui reste à jour en dessous.
  - **Masquer automatiquement** (activé par défaut) : la barre ou le dock se cachent et les apps
    prennent tout l'écran ; la souris tout en bas (ou en haut) les fait sortir.
  - **Mélangeur** : un clic sur le volume de la barre ou du dock ouvre le mélangeur (volume
    général, sortie audio, volume de chaque app).
  - **Lecteur de la barre et du dock** redessiné : pochette, titre qui défile s'il est long,
    artiste et progression ; au survol, précédent, lecture et suivant prennent leur place.
- **Point d'entrée local** (Réglages, désactivé par défaut) : tes scripts parlent à Photon sur
  127.0.0.1, avec un jeton. `POST /notify` affiche une notification, `POST /tile` remplit le
  nouveau widget **Tuiles**. Exemple PowerShell prêt à copier.
- **Agents** : Photon dit quand une session Claude Code attend ta réponse ou a fini, et le widget
  liste les sessions récentes. Hooks à copier dans Réglages (Claude Code sous Windows ou dans WSL).
- **Micro coupé** : un raccourci au choix (Réglages, aucun par défaut) coupe ou rétablit le
  micro partout ; une carte reste affichée tant qu'il est coupé. Widget **Appel** : bouton micro, app qui l'utilise, durée.
- **Étagère** : dépose des fichiers depuis l'Explorateur, ressors-les en les glissant vers une
  autre app (plusieurs à la fois avec Ctrl ou Maj), ouvre-les, retire-les. Fichier déplacé ou
  supprimé : grisé. Liste commune à tous les profils.
- **Vers mon téléphone** (Étagère) : QR code à scanner sur le même Wi-Fi, rien à installer. Le
  téléphone télécharge les fichiers de l'étagère et envoie les siens dans Téléchargements ›
  Photon (2 Go par fichier, jamais d'écrasement). Partage arrêté à la fermeture du QR ou après
  10 min ; refusé sur un réseau « Public ».
- **Télécommande** (option de l'Étagère, désactivée par défaut) : après un code à 4 chiffres tapé
  dans Photon, le téléphone gère la musique, le volume, le micro et lance les apps du Lanceur.
- **Paroles synchronisées** dans tous les widgets de musique (Spotify, Deezer, SoundCloud,
  YT Music, design sobre ou « Adapté ») : réglage « Afficher les paroles », ligne en cours au
  milieu. Comme avant, seul le design « Adapté » de Spotify les montre sans réglage.
- **Couleurs de la pochette** : « Teinter selon la pochette » (réglage de chaque widget de
  musique) et « Teinter Photon selon la musique » (Réglages › Fond) : le verre prend la couleur
  de la pochette pendant la lecture, en douceur, et revient à la teinte du thème à l'arrêt.
- **Chat Twitch** dans le widget Twitch (bouton bulle) : le chat d'un live suivi ou de n'importe
  quelle chaîne, en lecture seule, sans compte. Couleurs des pseudos, badges (réglable),
  défilement en pause quand on remonte.
- **Presse-papiers complet** : garde aussi les images (miniature, recopie, glisser vers une
  autre app), les fichiers copiés dans l'Explorateur (recopiés comme des fichiers, glissables) et
  les liens (bouton pour les ouvrir). Recherche, filtres par type, « Tout effacer » (les épinglés
  restent). L'historique survit au redémarrage (réglage pour ne garder que les épinglés) ; les
  copies des gestionnaires de mots de passe ne sont jamais gardées. Les épingles d'avant sont reprises.
- **Accès rapides** : Wi-Fi, Bluetooth et mode d'alimentation d'un clic ; lumière nocturne,
  mode avion, économiseur de batterie et Ne pas déranger ouvrent la bonne page des Paramètres
  (clic droit sur une tuile : Paramètres).
- **6 nouveaux widgets** :
  - **Calculatrice** : calculs au clavier ou au pavé, derniers résultats à copier.
  - **Devises** : conversion et paires favorites, au taux du jour de la BCE.
  - **Qualité de l'air** : indice européen et pollens, avec un conseil (ville du widget Météo par défaut).
  - **Soleil et lune** : lever, coucher, heure dorée, phase de la lune.
  - **Progression** : part écoulée du jour, de la semaine, du mois, de l'année ou jusqu'à une date.
  - **Sites en ligne** : vérifie que tes sites répondent, notification s'ils tombent puis reviennent.
- **Notifications Windows** dans Photon (widget **Notifications**) : celles des autres apps,
  groupées par app. Clic : ouvre l'app ; effacer dans Photon, ou aussi dans Windows. Par app :
  la masquer ou la relayer en carte de Photon. Coupé par défaut (Réglages › Notifications
  Windows) ; lues sur ce PC et gardées en mémoire seulement.
- **Barre de jeu** (Réglages › Barre de jeu, coupée par défaut) : FPS, CPU, GPU, RAM,
  températures et réseau par-dessus les jeux en plein écran fenêtré ou sans bordure. Apparaît
  avec une app en plein écran ou des apps choisies ; coin, opacité, taille, fond et raccourci
  réglables. Elle laisse passer les clics. Le FPS demande les droits du suivi de performances de
  Windows (aide dans les réglages).
- **Enregistrer** (widget) : filme un écran ou une fenêtre, avec le son du PC et le micro au
  choix, en WebM dans `Vidéos\Photon`. Raccourci global pour démarrer ou arrêter ; une carte
  reste affichée pendant l'enregistrement, hors de la vidéo. Derniers enregistrements à ouvrir
  d'un clic.
- **Sites épinglés** (widget) : tes sites favoris ouverts dans un tiroir de Photon, sans le
  quitter (version mobile au choix). Isolé : aucun accès à Windows ; fermé quand Photon se cache.
- **Widgets sur le bureau** : en mode édition, l'épingle d'une carte la pose aussi sur le bureau,
  derrière les fenêtres (visible avec Win+D). Déplacer, redimensionner et désépingler au survol ;
  place et taille gardées. 8 au plus, ils suivent le profil actif.
- **Widgets externes** : plugins HTML dans `%APPDATA%\Photon\plugins\`, isolés (sans réseau ni
  accès à Windows), rubrique « Externes » du menu Ajouter. Coupé par défaut (Réglages › Widgets
  externes). Exemple dans `docs/plugin-exemple/`.
- **Barre des tâches** (Réglages › Barre des tâches, coupé par défaut) : la barre de Photon
  remplace celle de Windows, cachée sur tous les écrans. Bouton Démarrer (clic droit : ouvrir
  Photon, réglages, rétablir la barre de Windows), apps épinglées puis ouvertes avec leur icône,
  point sous l'app ouverte et trait sous celle au premier plan. Clic : lancer, passer à la
  fenêtre ou la réduire ; clic milieu : nouvelle fenêtre ; survol : la liste de ses fenêtres.
  - Les fenêtres agrandies ne passent pas sous la barre de Photon (place réservée par écran).
  - Apps épinglées : ajouter, retirer, ou importer celles de la barre de Windows.
  - Sécurité : la barre de Windows revient quand l'option est coupée, quand Photon quitte ou
    plante, au démarrage suivant, et tout de suite avec **Ctrl+Alt+Maj+R**.

### Amélioré

- **Îlot en vrai verre** : on voit à travers la pilule, la carte et les pop-ups, flouté et
  saturé, avec un liseré clair en haut et sombre en bas, un reflet, un grain léger et une ombre
  douce. Les boutons de la carte deviennent de petites perles de verre. Réglages › Îlot › Verre
  de l'îlot :
  - **Fond d'écran flouté** (par défaut) : aucun calcul, et l'îlot reste visible dans les
    captures et les vidéos.
  - **Flou réel de l'écran** : les fenêtres derrière l'îlot transparaissent aussi (moins de 1 %
    d'un cœur, seulement îlot visible). L'îlot n'apparaît alors plus dans les captures et les
    vidéos (OBS, Discord).

### Corrigé

- **Lueurs** : la lueur des anneaux (Pomodoro, Cerveau, disque de YT Music) n'est plus coupée en
  carré autour de l'anneau.
- **Sorties** : un widget ajouté ou réglé à nouveau affiche ses données en quelques secondes,
  au lieu de rester sur « Lecture… » jusqu'à une minute.
- **Réglages** : les réglages à plusieurs options (Îlot, notifications par source, point d'entrée
  local…) s'enregistrent à nouveau ; la case se décochait toute seule.

## 1.5.0 · 6 novembre 2026

### Amélioré

- **Notes** : chaque carte a sa propre note, on peut en mettre plusieurs sur un profil.
  - Titre, bouton copier, mots et date de modification en bas.
  - **Carnet** (icône en haut à droite) : toutes les notes, de tous les profils, la plus récente
    en haut. Ouvrir une note dans la carte, en créer une, en supprimer une (2e clic pour
    confirmer), chercher dès 6 notes. Supprimer une carte ne supprime pas sa note.
  - Listes : Entrée continue « - », « 1. » ou « [ ] » ; Entrée sur une puce vide la retire.
  - Réglages (mode édition) : taille du texte, police (Sans, Serif, Mono), mots et date en bas,
    correcteur orthographique.
  - La note d'avant reste dans la carte Notes déjà en place.

## 1.4.0 · 6 novembre 2026

### Nouveau

- **Cours** : deux designs au choix, repris des maquettes.
  - « Vedette » (3 × 3) : un actif en grand, courbe sur 1 jour, 5 jours, 1 mois ou 1 an,
    survol de la courbe pour lire le cours d'un moment, flèches ou molette pour changer d'actif,
    place ouverte ou fermée.
  - « Marché » (6 × 3) : la liste suivie à gauche, l'actif choisi à droite avec un graphique
    détaillé (niveaux, dates, plus haut, plus bas, veille).
- Noms plus courts (« Apple » au lieu de « Apple Inc. ») et courbe du jour plus fine (5 min).
- **Widgets favoris** : une étoile sur chaque widget du menu « Ajouter » et du catalogue. Les
  favoris passent en tête, dans une rubrique « Favoris », pour tous les profils.
- Cours : les symboles introuvables sont signalés dans les trois designs, l'heure d'ouverture
  reste juste au changement d'heure, et l'actif choisi ne change plus quand un cours arrive.

## 1.3.0 · 3 novembre 2026

### Nouveau

- **Designs au choix** (mode édition, pastilles en haut de la carte), repris des maquettes :
  - **Horloge** : « Journée » (secondes en accent, 24 barres des heures, semaine et jour de
    l'année) et « Cadran » (les secondes font le tour).
  - **Usage Claude** : « Jauge » (anneau de la session et du temps écoulé, ce qu'il reste) et
    « Tableau » (session, 7 jours, histogramme, projection au rythme actuel). Offre à choisir
    (Pro, Max 5x, Max 20x) : les limites sont estimées, Anthropic ne les publie pas en tokens.
  - **Météo** : « Détails » (plus la carte grandit, plus elle en montre : heures, vent,
    humidité, pluie, UV, lever et coucher, 5 jours) et « Soleil » (course du soleil, carte
    teintée selon sa position, violette la nuit).
  - **Habitudes** : « Aujourd'hui » (un rond à cocher par habitude, points des 7 jours) et
    « Historique » (20 semaines, record, part des 30 derniers jours ; clic sur un jour pour le
    cocher).
  - **Son** : « Molette » (arc à tourner) et « Mélangeur » (volume en segments et volume de
    chaque app qui joue du son, comme le mélangeur de Windows).
- Chaque design a sa taille minimale : la carte s'agrandit d'elle-même quand on le choisit et
  ne peut pas descendre en dessous.
- **Widget Twitch** : les streamers que tu suis qui sont en live (pseudo, jeu, titre, spectateurs,
  durée ; aperçu du live sur une carte large). Connexion à Twitch dans une fenêtre Photon, ou
  chaînes ajoutées à la main sans compte. Clic : le live dans le navigateur.
- **Widget Cerveau** (rubrique Apprendre), pour devenir plus intelligent en 3 onglets. Claude
  Code fait le travail en coulisse, seulement quand tu cliques, sans outils et sans toucher à tes
  conversations.
  - **Mémoire** : colle un cours, des notes ou un article, Claude en tire des cartes de révision.
    Tu les revois en répétition espacée (FSRS, l'algorithme d'Anki) : la carte se retourne, tu
    notes de Encore à Facile, elle revient juste avant que tu l'oublies. La carte des
    connaissances montre chaque paquet comme une étoile, verte si solide, rouge si elle s'efface.
    Un paquet « Apprendre à apprendre » est offert au départ.
  - **Entraînement** : une séance de 10 minutes par jour en 4 épreuves (un problème corrigé par
    Claude, 5 questions de calibration où tu paries ta confiance, un piège logique à repérer, une
    notion à expliquer façon Feynman). XP, niveaux, série de jours et frise d'activité ; le
    graphique de calibration montre si tu es trop sûr de toi.
  - **Coach** : un objectif (« apprendre Rust en un mois ») devient un parcours d'étapes. Un
    pré-test mesure d'où tu pars ; chaque étape se transforme en cartes ou en exercice Feynman.

### Amélioré

- **Sons** : Bois (marimba feutré) devient l'ambiance par défaut.
- **Musique, design « Adapté »** : tient dans une carte de 3 × 3 cases (4 × 4 avant) et suit la
  taille de la carte : pochette, disque et onde grandissent, plus de paroles (Spotify) et de
  titres « À suivre » (YT Music) quand il y a de la place.

### Corrigé

- Une carte au design exigeant (musique « Adapté ») pouvait grandir d'une case pour rien au
  démarrage : la grille n'avait pas encore sa vraie largeur.

### Retiré

- **Ambiances Piano et Industriel** : il en reste cinq (Verre, Bois, Souffle, Onde, Tactile).
  Qui avait choisi l'une des deux retrouve Bois.

## 1.2.0 · 3 novembre 2026

### Nouveau

- **16 widgets** :
  - **Tirage au sort** : dés (1 à 6, de 4 à 100 faces), pile ou face, un nom dans une liste
    (avec ou sans remise), un nombre entre deux bornes.
  - **Anniversaires** : prochains anniversaires et âge atteint ; rappel la veille et le jour J.
  - **Abonnements** : coût par mois et par an, prochain prélèvement de chacun ; rappel la veille
    (et 7 jours avant un abonnement annuel).
  - **Budget du mois** : plafond, dépenses par catégorie, reste à dépenser par jour.
  - **Corbeille** : taille, vider (avec confirmation), ouvrir.
  - **Captures récentes** : dernières captures d'écran, à glisser directement dans Discord ou
    un mail, à copier ou jeter.
  - **Scripts** : lance `npm run dev` (ou toute commande) dans un dossier, voyant, sortie,
    bouton stop ; tout s'arrête quand Photon quitte.
  - **Test micro** : vumètre, avis sur le niveau, enregistrement de 5 s réécouté aussitôt.
  - **Traduction** : traduit pendant la frappe (MyMemory sans clé, DeepL avec une clé gratuite).
  - **Jeux gratuits** : jeux offerts sur Epic Games (et ceux de la semaine suivante), Steam, GOG.
  - **Bus et tram** : prochains passages en temps réel à un arrêt Divia (Dijon).
  - **Matchs** : foot (ligue ou équipe), League of Legends, Valorant : en direct, à venir,
    résultats.
  - **Sorties** : jeux attendus sur Steam ; films et séries avec une clé TMDB gratuite.
  - **Actualités** : les derniers articles sur tes sujets (mots-clés lus sur Google Actualités, ou
    l'adresse RSS d'un site), filtre par sujet, clic pour ouvrir l'article. Lus en fond toutes les
    30 min, jamais à l'ouverture.
  - **Citations** : une citation par jour parmi les thèmes cochés (motivation, business, code,
    philosophie, science, sport, art, humour) et tes propres citations ; « Une autre », « Copier ».
  - **Échecs** : problème du jour Lichess avec série de jours, entraînement (problèmes à la chaîne,
    indice, solution), partie contre l'ordi (Facile, Moyen, Difficile ; Blancs, Noirs ou au hasard ;
    annuler) ou à deux sur le même écran. Les parties en cours sont gardées.
- **Notifications** : toutes passent par un même système, réglable dans Réglages ›
  Notifications (tout couper, ou source par source, et notification d'essai). L'avertissement
  avant un arrêt du PC part toujours.
- **Notifications de Photon** : cartes de verre fumé aux couleurs du thème, en bas à droite de
  l'écran du curseur. Icône du widget (ou pochette), boutons (« Suivant » pour la musique,
  « Revenir » pour un profil auto, « Annuler » avant un arrêt du PC), barre de temps qui se
  met en pause au survol, petit tintement. Les rappels restent jusqu'au clic. En jeu plein
  écran ou en Ne pas déranger, Windows prend le relais. Réglages › Notifications › Style :
  Photon ou Windows.
- **Ambiances sonores** : sept sound designs au choix dans Réglages › Sons, avec « Écouter
  l'ambiance ». Synthétisés : Verre (celui d'avant), Bois (marimba feutré), Souffle (de l'air,
  presque rien). À partir de vrais sons : Onde, Piano et Industriel (kits SND), Tactile
  (Kenney). Tous calés sur le même volume ressenti.
- **Rappels** : Agenda (5 à 60 min avant chaque événement, réglé dans le widget), Compte à
  rebours (la veille et le jour J), Micro-entreprise (déclaration URSSAF 7 jours avant puis le
  dernier jour), Suivi du temps (chrono qui tourne depuis plus de 4 h).
- **Animation d'ouverture** : à la toute première ouverture, un point de lumière éclate, le nom
  « Photon » apparaît puis rejoint l'en-tête, l'interface et les widgets arrivent en cascade et
  le raccourci est montré. Deux variantes : plein écran (14 s) et fenêtre (10 s). Clic ou
  touche (ou le raccourci de Photon) pour passer ; Réglages › « Revoir l'animation
  d'ouverture ».

## 1.1.0 · 2 novembre 2026

### Nouveau

- **Sons** : petit sound design généré à la volée (ouverture, fermeture, clics, réglages,
  profils, mode édition). Réglages « Sons » : activer, volume, trois familles de sons.
- **Menu « Ajouter »** : widgets rangés par rubrique, avec recherche (sans accents, Entrée
  ajoute le premier) et une phrase qui dit ce que fait chacun. « Voir tous les widgets en
  aperçu » ouvre un catalogue avec le vrai widget.
- **Musique « Adapté »** : volume sur les 4 lecteurs, YT Music fidèle à la maquette, file
  « À suivre ». La carte grandit à la taille où le design tient et ne descend plus en dessous.

### Amélioré

- **Arrondis** : tous suivent celui des cartes (Réglages › Arrondi) : champs, tuiles, menus et
  boutons s'arrondissent ensemble. Arrondi par défaut 24 px. En mode fenêtre, la bordure suit
  les coins de Windows ; en mode édition, l'arc de redimensionnement et le × épousent le coin.
- **Profils** : compatibles d'une version à l'autre. Numéro de format avec conversions
  automatiques ; widgets, réglages et champs inconnus gardés (retour en arrière sans perte) ;
  un fichier illisible est mis de côté en `.broken-<date>` au lieu d'être écrasé.

### Corrigé

- Les widgets ne bougent plus tout seuls (après la barre seule, un redémarrage ou une fenêtre
  étroite). Les profils déjà mélangés sont à remettre en place une fois.

## 1.0.0 · 31 octobre 2026

Première version : grille de widgets sur verre, barre de commande, profils avec bascule
automatique, thèmes, plein écran ou fenêtre.
