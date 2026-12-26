<div align="center">

<img src="assets/logo.svg" alt="" width="88" />

# Photon

**Une fenêtre de verre pleine de widgets, à un raccourci de distance.**

![Windows 10 / 11](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?logo=windows&logoColor=white)
![Version](https://img.shields.io/badge/version-1.7.1-7aa2ff)
![Widgets](https://img.shields.io/badge/widgets-72-ff9d6c)
![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

<img src="docs/images/travail.webp" alt="Photon ouvert sur le profil Travail : horloge, météo, cours, to-do, notes, habitudes, pomodoro, système et fuseaux horaires sur un panneau de verre" width="100%" />

</div>

Photon s'ouvre d'un raccourci (**Win+Alt+Espace** par défaut) par-dessus tout le reste et remplace le
bureau : une grille de widgets que tu disposes toi-même, sur un panneau de verre flouté. Il est
créé au démarrage puis seulement affiché ou caché : l'ouverture est instantanée.

## Un profil par moment de la journée

Une disposition et un thème par usage. On passe de l'un à l'autre d'un clic, avec **Ctrl+1**,
**Ctrl+2**…, ou tout seul au lancement d'une app ou à une heure donnée.

<div align="center">
<img src="docs/images/profils.webp" alt="Bascule animée entre les profils Travail, Chill et Focus" width="100%" />
</div>

<table>
  <tr>
    <td width="50%"><img src="docs/images/chill.webp" alt="Profil Chill : lecteur Spotify, horloge cadran, météo soleil, échecs, citation, soleil et lune, compte à rebours, lecteur Deezer" /></td>
    <td width="50%"><img src="docs/images/focus.webp" alt="Profil Focus : horloge, pomodoro, pause des yeux, to-do, suivi du temps, progression, historique d'habitudes, note" /></td>
  </tr>
  <tr>
    <td align="center"><b>Chill</b> : musique, échecs, météo, compte à rebours</td>
    <td align="center"><b>Focus</b> : pomodoro, suivi du temps, habitudes</td>
  </tr>
</table>

## Une barre de commande

Tape pour lancer une app ou un fichier, calculer, chercher sur le web ou demander à Claude.
Commence par `>` pour les commandes (son, musique, pomodoro, mise en veille…). **Alt+Espace** ouvre
la barre seule, sans le reste.

<table>
  <tr>
    <td width="50%"><img src="docs/images/cmd.webp" alt="Barre de commande : commandes du pomodoro après avoir tapé « > pomo »" /></td>
    <td width="50%"><img src="docs/images/calc.webp" alt="Barre de commande : calcul 1499 × 12 × 0,8 = 14 390,4" /></td>
  </tr>
  <tr>
    <td align="center">Commandes avec <code>&gt;</code></td>
    <td align="center">Calculs, web, Claude</td>
  </tr>
</table>

## Ta grille, tes widgets

Le crayon passe en mode édition : déplace, redimensionne, retire, épingle sur le bureau. Beaucoup
de widgets ont plusieurs designs (Classique, Journée, Cadran pour l'horloge…), au choix dans la carte.

<img src="docs/images/edit.webp" alt="Mode édition : choix du design de chaque widget, réglages dans les cartes, boutons épingler et supprimer" width="100%" />

**Ajouter** ouvre la liste des widgets par rubrique, avec recherche. **Voir tous les widgets en
aperçu** ouvre le catalogue : chaque widget y tourne en direct avant d'être posé.

<table>
  <tr>
    <td width="50%"><img src="docs/images/add.webp" alt="Menu Ajouter : widgets classés par rubrique avec recherche" /></td>
    <td width="50%"><img src="docs/images/catalog.webp" alt="Catalogue de 71 widgets avec aperçu en direct du widget Progression" /></td>
  </tr>
  <tr>
    <td align="center">Menu « Ajouter »</td>
    <td align="center">Catalogue avec aperçu en direct</td>
  </tr>
</table>

## Le compagnon

Une petite boule de lumière qui vit sur tes fenêtres (Réglages › Compagnon). Elle se pose sur la
fenêtre active et la suit, saute de l'une à l'autre, se cache en plein écran ; attrape-la à la
souris et lance-la. **Win+Alt+C** (ou un clic) ouvre sa bulle : il répond via Claude, et en mode
Agent il agit (fenêtres, apps, musique, pomodoro, to-do, notes, rappels) après ton accord. Il
annonce tes notifications, lit une capture d'écran, met un casque et danse quand ta musique joue.
Laissé tranquille, il se promène d'une fenêtre à l'autre et te parle de temps en temps (les deux se
règlent ou se coupent).

<img src="docs/images/companion.webp" alt="Le compagnon posé sur le bord de la fenêtre de Photon, sa bulle ouverte : il liste les trois tâches restantes de la to-do et le temps du pomodoro" width="100%" />

## L'îlot et le dock

L'îlot (Réglages › Îlot) est une pilule façon Dynamic Island : heure, musique, minuteur, pop-ups de
volume, de luminosité ou de batterie. En **dock**, il devient une barre flottante avec tes apps et
tes widgets (heure, météo, lecteur, système, pomodoro), et peut remplacer la barre des tâches de
Windows. Trois looks :

<div align="center">
<img src="docs/images/dock-obsidian.webp" alt="Dock Obsidienne : apps, visualiseur aux couleurs de la pochette, heure, météo, lecteur, système et pomodoro" width="100%" />
<p><b>Obsidienne</b> : pendant la musique, l'îlot devient un visualiseur aux couleurs de la pochette</p>
<img src="docs/images/dock-drop.webp" alt="Dock Goutte : îlot et lecteur fusionnés en une capsule avec titre et pochette" width="100%" />
<p><b>Goutte</b> : l'îlot et le lecteur ne font qu'une capsule</p>
<img src="docs/images/dock-horizon.webp" alt="Dock Horizon : barre fine avec capsule musique et égaliseur" width="100%" />
<p><b>Horizon</b> : barre fine, égaliseur sous la pochette</p>
</div>

## Ton thème

Fond d'écran Windows, image, dégradé ou scène lumineuse ; accent extrait du fond ; flou, opacité,
arrondi, densité et police réglables, pour un profil ou pour tous.

<img src="docs/images/settings.webp" alt="Réglages du thème : fond, couleur d'accent, flou et opacité du verre, arrondi, densité, police" width="100%" />

> Les captures viennent d'un profil de démonstration : tâches, notes, habitudes et morceau sont
> fictifs.

## Tout ce qu'il fait

- **Grille libre** : déplace, redimensionne, ajoute ou retire des widgets (crayon en haut à droite).
- **Barre de commande** : **Alt+Espace** ouvre la barre seule. Elle lance une app ou un fichier ; tape
  `>` pour les commandes (son, musique, pomodoro, mise en veille…).
- **Profils** : une disposition par usage (Travail, Chill, Gaming, Focus, Minimal ou vierge),
  avec bascule automatique au lancement d'une app ou selon l'heure. Un profil Focus active « Ne pas
  déranger » et le pomodoro.
- **Thèmes** : fond d'écran, image, dégradé ou scène lumineuse ; accent extrait du fond ; flou,
  opacité, arrondi (tous les coins le suivent), densité et police réglables, par profil ou pour
  tous.
- **Notifications** : cartes de verre aux couleurs du thème (ou celles de Windows), rappels de
  l'Agenda, des anniversaires, des abonnements, de l'URSSAF…, source par source.
- **Sons** : sound design discret, cinq ambiances au choix (Réglages › Sons), réglable ou coupé.
- **Menu « Ajouter »** : widgets par rubrique, recherche, et catalogue avec aperçu en direct.
- **Plein écran ou fenêtre**, au choix de l'écran, avec flou en direct en mode fenêtre. En fenêtre,
  **Rester ouvert** la garde affichée en permanence (deuxième écran, par exemple).
- **Animation d'ouverture** à la toute première ouverture (passable d'un clic ou d'une touche,
  à revoir dans Réglages › Général).
- **Îlot** (optionnel, Réglages › Îlot) : petite pilule en haut de l'écran, façon Dynamic Island,
  avec l'heure, la musique et le minuteur ; au survol, contrôles musique et prochain événement.
  Se cache ou se réduit à un point pendant un jeu ou une vidéo en plein écran, règles par app.
  Pop-ups système dedans : volume, luminosité, sortie audio, chargeur, batterie faible, verrous.
- **Étagère et téléphone** : fichiers posés de côté et ressortis par glisser ; bouton « Vers mon
  téléphone » = QR code d'une page servie par Photon sur le Wi-Fi (télécharger l'étagère, envoyer
  des fichiers dans Téléchargements › Photon), 10 min au plus, refusé sur un réseau « Public ».
  Télécommande en option (musique, volume, micro, apps du Lanceur) après un code à 4 chiffres.
  HTTP et non HTTPS (un certificat auto-signé n'apporterait qu'une alerte sur le téléphone) ;
  accès par jeton de 192 bits dans l'adresse. Au premier partage, Windows peut demander d'autoriser
  Photon dans le pare-feu : accepter pour les réseaux privés, sinon le téléphone ne voit rien.
- **Barre de jeu** : FPS, CPU, GPU, RAM, températures et réseau par-dessus les jeux en plein
  écran fenêtré (Réglages › Barre de jeu, coupée par défaut).
- **Widgets sur le bureau** : en mode édition, l'épingle d'une carte la pose aussi sur le bureau
  (8 au plus), derrière les fenêtres, visible avec Win+D ; déplacer, redimensionner et désépingler
  au survol.
- **Widgets externes** : plugins HTML isolés (Réglages › Widgets externes, coupé par défaut), voir
  « Créer un widget externe ».

## Widgets

72 widgets, classés comme dans le menu « Ajouter ».

| Rubrique             | Widgets                                                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Temps                | Horloge, Fuseaux horaires, Agenda, Compte à rebours, Jours fériés, Pomodoro, Progression, Soleil et lune, Suivi du temps                                                 |
| Infos                | Météo, Cours (bourse et crypto), Devises, Actualités, Citations, Qualité de l'air, Bus et tram (Divia), Matchs (foot, LoL, Valorant), Jeux gratuits, Sorties             |
| Organisation         | Ma journée, To-do, Notes, Habitudes, Pause des yeux, Anniversaires, Abonnements, Budget du mois, Micro-entreprise, Moyenne                                               |
| Musique et médias    | Spotify, Deezer, SoundCloud, YT Music (design sobre ou « Adapté » au service, paroles synchronisées, teinte de la pochette), Twitch, Son, Enregistrer, Image, GIF, Vidéo |
| Jeux                 | Échecs : problème du jour, entraînement, contre l'ordi (3 niveaux), à deux                                                                                               |
| Apprendre            | Cerveau : cartes de révision tirées d'un cours par Claude (répétition espacée), séance de muscu mentale du jour, coach d'apprentissage                                   |
| Raccourcis et outils | Lanceur, Dossiers, Étagère, Presse-papiers, Calculatrice, Pipette, Traduction, Captures récentes, Sites épinglés, Tirage au sort, Anti-veille, Minuteur d'arrêt          |
| Système              | Système, Disques, Réseau, Processus, Batteries, Corbeille, Test micro, Appel, Accès rapides, Notifications                                                               |
| Développement et IA  | Claude, Usage Claude, Agents, Projets Git, Outils dev, Scripts, Ports, Sites en ligne, Tuiles                                                                            |
| Externes             | Widget externe : tes propres plugins HTML                                                                                                                                |

Nouveautés de chaque version : [CHANGELOG.md](CHANGELOG.md).

## Installer

Lance `Photon-Setup-<version>.exe` (construit avec `npm run dist`, voir plus bas). Photon s'ouvre
une première fois, puis reste dans la zone de notification : rouvre-le avec le raccourci.

## Développer

Toutes les commandes se lancent **depuis Windows** (PowerShell ou terminal VS Code Windows), jamais
depuis WSL : `npm install` y installerait les binaires Linux d'Electron.

```powershell
npm install
npm run dev        # Photon avec rechargement à chaud
npm run dev:test   # profil de test à part (%TEMP%\photon-test), menu Debug dans la zone de notification
npm run dist       # installateur dist/Photon-Setup-<version>.exe
```

Avant chaque commit : `npm run typecheck`, `npm run lint` et `npm test` au vert.

```
src/
├─ main/       processus principal : fenêtre, raccourcis, fichiers, accès à Windows
├─ preload/    pont window.photon, seule porte entre l'interface et Windows
├─ shared/     modèle des données (validation, versions) et contrat de window.photon
└─ renderer/   interface Svelte : grille, barre, profils, thèmes, widgets/
```

Sécurité : `contextIsolation` et `sandbox` actifs, pas de `nodeIntegration`. L'interface ne parle
à Windows que via `window.photon` (`src/shared/api.ts`).

## Où sont tes données

Dans `%APPDATA%\Photon\`, en JSON lisible et modifiable à la main :

| Fichier              | Contenu                                                                        |
| -------------------- | ------------------------------------------------------------------------------ |
| `settings.json`      | raccourcis, mode, écran, profil actif, thème global                            |
| `themes/<nom>.json`  | fond, accent, flou, opacité, arrondi, densité, police                          |
| `profiles/<id>.json` | un profil : nom, règles, widgets (type, position, taille, réglages)            |
| `data/<clé>.json`    | données partagées (notes, to-do…) ; `<clé>-<profil>.json` si propres au profil |
| `tiles.json`         | tuiles envoyées par tes scripts (point d’entrée local, POST /tile)             |
| `cap/`               | widget Ma journée : session chiffrée par Windows, dernière journée lue         |
| `plugins/<id>/`      | widgets externes installés (`manifest.json`, `index.html`…)                    |

Chaque fichier est écrit de façon atomique avec une copie `.bak`. Un fichier abîmé est remplacé par
sa copie, puis par les valeurs par défaut ; avant d'être réécrit, il est mis de côté en
`.broken-<date>`. Un profil supprimé devient `<id>.json.deleted`.

### Mises à jour sans casse

Les profils portent un numéro de format (`version`). À la lecture, Photon applique les conversions
qui manquent (`MIGRATIONS` dans `src/shared/model.ts`) ; tout champ absent prend sa valeur par
défaut. Ce qu'une version ne connaît pas est gardé tel quel : un widget retiré reste dans le profil
(invisible) et revient s'il est réinstallé, un réglage ou un champ d'une version plus récente
survit à un retour en arrière.

Pour un widget publié, ne renomme ni son dossier ni ses clés de réglage sans ajouter une étape de
conversion (avec test).

## Créer un widget

Un widget = un dossier dans `src/renderer/widgets/`. Photon le découvre tout seul au démarrage :
rien d'autre à modifier.

1. Copie `src/renderer/widgets/_template/` vers `src/renderer/widgets/meteo/` (le nom du dossier
   devient le type du widget dans le profil).
2. Dans `manifest.ts`, décris le widget :

   ```ts
   import SunIcon from 'phosphor-svelte/lib/SunIcon'
   import type { WidgetManifest } from '../types'
   import Weather from './Weather.svelte'

   export type WeatherSettings = { city: string }

   const manifest: WidgetManifest<WeatherSettings> = {
     name: 'Météo', // nom dans le menu « Ajouter »
     category: 'info', // rubrique du menu et du catalogue (liste : CATEGORIES dans widgets/types.ts)
     description: 'Température et prévisions de la ville choisie.', // une phrase : ce qu'il fait
     icon: SunIcon, // icône Phosphor (import par chemin, suffixe Icon)
     size: { w: 3, h: 2, minW: 2, minH: 2 }, // en cases ; la grille a 12 colonnes
     defaults: { city: 'Paris' }, // réglages d'une nouvelle instance
     component: Weather
   }

   export default manifest
   ```

   Optionnel : `minSize(settings)` renvoie la place minimale du contenu en px selon les réglages
   (ou `null`). La grille la convertit en cases, agrandit la carte quand le réglage change et
   empêche de la réduire en dessous. Exemple : le design « Adapté » des lecteurs de musique.
   Plusieurs designs : un réglage `design`, `lib/DesignPicker.svelte` en mode édition (pastilles)
   et `cardPx(w, h)` pour un minimum en cases de maquette (exemple : `widgets/clock/`).

3. Dans le composant, reçois tes réglages :

   ```svelte
   <script lang="ts">
     import type { WidgetProps } from '../types'
     import type { WeatherSettings } from './manifest'

     let { settings, editing, save }: WidgetProps<WeatherSettings> = $props()
   </script>
   ```

   - `settings` : les réglages de cette instance (valeurs par défaut si absents ou abîmés).
   - `editing` : vrai en mode édition ; montre alors tes réglages.
   - `save(nouveauxRéglages)` : enregistre les réglages dans le profil.
   - `preview` : vrai dans l'aperçu du catalogue (« Voir tous les widgets »). Le widget y tourne
     avec ses réglages par défaut et des vraies données, sans clic possible. S'il envoie un réglage
     à Photon dès le montage (comme « Pause des yeux »), il ne doit pas le faire en aperçu.

4. Pour lire le système, passe par `window.photon` (liste dans `src/shared/api.ts`) et rafraîchis
   seulement quand Photon est affiché :

   ```ts
   import { pollWhileVisible } from '../../lib/poll.svelte'

   let cpu = $state(0)
   pollWhileVisible(async () => {
     cpu = (await window.photon.cpuRam()).cpu
   }, 2000)
   ```

5. Pour prévenir par une notification Windows : un rappel daté (à partir des réglages du widget)
   s'ajoute dans `dueReminders` (`src/main/reminders.ts`, vérifié chaque minute, testé) ; un
   événement tenu par Photon (fin de minuteur…) appelle `notify(source, { title, body })` de
   `src/main/notify.ts`. Dans les deux cas, déclare la source dans `NOTIFY_SOURCES`
   (`src/shared/model.ts`) : elle apparaît dans Réglages › Notifications pour être coupée.

Règles : la carte de verre, le survol et la gestion des pannes sont fournis par Photon (un widget qui
plante affiche une erreur dans sa case seulement). Anime uniquement `transform` et `opacity`. Pour un
chiffre qui change, utilise `lib/RollingNumber.svelte`. Dimensionne le contenu sur la carte avec
les unités `cqw` / `cqh`. Couleurs, rayons, ombres, tailles et durées : tokens de
`src/renderer/tokens.css`, jamais en dur.

## Îlot : afficher une activité (développeurs)

Une fonction de Photon (HUD du volume, alerte, micro coupé…) peut s'afficher un moment dans
l'îlot, depuis le processus principal :

```ts
import { hideIslandActivity, showIslandActivity } from './island'

const shown = showIslandActivity({
  kind: 'volume', // origine
  title: 'Volume',
  body: '42 %', // facultatif
  icon: '🔊', // facultatif : 1 ou 2 caractères, ou image en data URL (sinon icône selon kind)
  progress: 0.42, // facultatif : barre de 0 à 1
  durationMs: 2000, // facultatif : 4 s par défaut (1 à 60 s)
  sticky: false, // true : reste jusqu'à hideIslandActivity(id)
  id: 'volume' // même id = mise à jour de la même activité
})
if (!shown) notify('…', { title: 'Volume', body: '42 %' }) // îlot désactivé ou caché : notification
```

`showIslandActivity` renvoie `false` quand l'îlot est désactivé, caché sur tous les écrans (app en
plein écran, Photon ouvert en plein écran) ou réduit à un point : l'appelant se rabat alors sur une
notification. La plus récente activité s'affiche ; textes et icône sont bornés dans
`src/shared/island.ts` (`parseActivity`, testé).

## Widgets sur le bureau (développeurs)

Un widget épinglé (champ optionnel `desk` du widget dans le profil : position et taille de sa
fenêtre) s'affiche dans une fenêtre transparente confiée à la fenêtre du bureau de Windows : elle
reste derrière les autres fenêtres et reste visible avec « Afficher le bureau ». Les épingles
suivent le profil actif. Règle des infos système : un widget épinglé est visible, donc il se met à
jour, mais `pollWhileVisible` le lit au plus toutes les 10 s, et rien ne tourne quand sa fenêtre
est entièrement couverte (Chromium la passe en « hidden »).

## Créer un widget externe

Un widget externe (plugin) est une petite page web, sans réseau et sans accès à Windows. Exemple
complet : [`docs/plugin-exemple/`](docs/plugin-exemple/).

1. Active **Réglages › Widgets externes › Autoriser les widgets externes**, puis **Ouvrir le dossier
   des plugins** (`%APPDATA%\Photon\plugins\`).
2. Crée un dossier au nom du plugin : minuscules, chiffres et tirets (`compteur`, `mon-widget`).
3. Mets-y `manifest.json` et `index.html` (plus tes `.js`, `.css`, images, polices) :

   ```json
   {
     "name": "Compteur",
     "description": "Une phrase.",
     "version": "1.0.0",
     "size": { "w": 3, "h": 2 }
   }
   ```

`name` (40 caractères) et `version` (`1`, `1.2`, `1.2.3`) sont obligatoires ; `size` en cases
(12 colonnes), 3 × 2 par défaut.

4. Le plugin apparaît dans le menu « Ajouter », rubrique **Externes**.

Ce que voit le plugin : il tourne dans une `<iframe sandbox="allow-scripts">` (origine opaque),
servie par `photon-plugin://<id>/`. Il ne lit que les fichiers de son dossier ; pas de `fetch`, pas
de site extérieur, pas de `window.photon`. Il parle à Photon par `postMessage` :

| Sens            | Message                                      | Effet                                                                  |
| --------------- | -------------------------------------------- | ---------------------------------------------------------------------- |
| plugin → Photon | `{ type: 'photon:ready' }`                   | Photon répond `photon:init`                                            |
| plugin → Photon | `{ type: 'photon:save', data: { … } }`       | enregistre ses réglages (JSON, 32 000 car.)                            |
| Photon → plugin | `{ type: 'photon:init', data, theme, size }` | ses réglages, le thème, la taille de la case                           |
| Photon → plugin | `{ type: 'photon:data', data }`              | réglages changés ailleurs (même plugin épinglé)                        |
| Photon → plugin | `{ type: 'photon:theme', theme }`            | thème changé (`accent`, `onAccent`, `text`, `muted`, `radius`, `font`) |
| Photon → plugin | `{ type: 'photon:size', size }`              | case redimensionnée (`width`, `height` en px)                          |

Fond de page transparent (la carte de Photon est derrière), sans `color-scheme` (sinon Chromium
peint un fond opaque). Un plugin cassé n'affiche son erreur que dans sa case. Les polices de Photon
ne sont pas visibles du plugin : `theme.font` retombe sur une police de Windows.

## Crédits

- Police [Satoshi](https://www.fontshare.com/fonts/satoshi) (Indian Type Foundry), licence ITF Free
  Font License : intégrée telle quelle, à ne pas modifier ni redistribuer seule.
- Icônes [Phosphor](https://phosphoricons.com) (MIT).
- Sons de l'ambiance Onde : kit [SND](https://snd.dev) de Dentsu (Yasuhiro Tsuchiya), gratuit
  pour un usage commercial ou non. Ses sons ne doivent être ni redistribués seuls ni utilisés
  comme logo sonore. Ici, ils sont découpés et normalisés.
- Sons de l'ambiance Tactile : [Kenney](https://kenney.nl/assets/interface-sounds) (CC0).
- [chess.js](https://github.com/jhlywa/chess.js) (BSD-2) : règles complètes des échecs (roque, prise
  en passant, promotion, mat, nulles), trop longues et piégeuses à recoder. Version figée : le bot
  (`widgets/chess/engine.ts`) utilise ses fonctions internes, `engine.test.ts` casse si elles changent.
- Problèmes d'échecs : [Lichess](https://lichess.org) (API publique, base de problèmes CC0).
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 (MIT, sans
  dépendance) : QR code du partage vers le téléphone ; un encodeur QR (Reed-Solomon, masques)
  ferait plusieurs centaines de lignes.
- Répétition espacée : algorithme [FSRS-4.5](https://github.com/open-spaced-repetition/fsrs4anki)
  (MIT), poids par défaut publiés.
- Actualités : flux RSS de Google Actualités (usage personnel) ou de chaque site.

Design doc : https://claude.ai/artifact/PozosXRE6sFL3Cmswz6uB1
