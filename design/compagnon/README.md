# Compagnon : planche des états

Référence visuelle du compagnon de bureau, exportée de Claude Design le 13 décembre 2026. Elle a
servi de source au V0. État du compagnon et report dans la 1.6 : [REPRISE.md](REPRISE.md).

- Spec : [SPEC.md](SPEC.md) (comportement, architecture, étapes V0 à V3), copie du 13 décembre 2026
  de la Claude Doc https://claude.ai/artifact/QatNAHpUrvCkonawtQd3Uh. Modifier l'une, reporter dans l'autre.
- Projet Claude Design : https://claude.ai/design/p/066b1d0e-2a53-4520-843b-3b612c006d5d

Ce dossier est exclu de `eslint` et de `prettier` (`eslint.config.mjs`, `.prettierignore`) : les
scripts exportés ne suivent pas les règles du dépôt. Ne pas les importer tels quels dans `src/`.

## Fichiers

| Fichier                    | Contenu                                                                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `SPEC.md`, `spec/`         | La spec du compagnon et ses trois schémas (comportement, architecture, étapes)                                             |
| `Compagnon Photon.dc.html` | La planche : en situation, tailles, anatomie, corps, émotions, bulle, menu, réglages, accents, mouvement réduit             |
| `companion.js`             | Moteur de la planche : rendu canvas 2D et animation procédurale. Les états (`ST`) sont des pistes de données : la référence des valeurs d'animation |
| `support.js`               | Moteur d'affichage de Claude Design (généré). Sans intérêt pour Photon                                                     |
| `github.md`                | Correspondance entre les écrans de la planche et les fichiers du dépôt                                                     |
| `shots/`                   | Captures des cases de la planche                                                                                           |
| `_ds/`                     | Copie du Photon Design System importée par la planche                                                                      |

Les 20 tokens CSS utilisés par la planche existent tous dans `src/renderer/tokens.css`.

## Ce que la planche reprend de Photon

| Écran de la planche                    | Fichiers du dépôt                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| Bulle : Écoute, Réfléchit, Parle       | `src/renderer/widgets/claude/Claude.svelte`, `Markdown.svelte`                        |
| Bulle : Validation                     | `src/renderer/widgets/claude/Approval.svelte`                                        |
| Verre de la bulle, menu du clic droit  | `src/renderer/app.css` (`.menu`), `src/renderer/toast/ToastCard.svelte`, `tokens.css` |
| Réglages › Compagnon                   | `src/renderer/theme/SettingsPanel.svelte`, `src/shared/model.ts` (`SHORTCUTS`)        |
| Corps du compagnon                     | `src/renderer/lib/Logo.svelte` (`.dot`, `.halo`, mode `thinking`)                     |

## Pour le V0

Porter `companion.js` en TypeScript, découpé comme prévu dans la spec (section Architecture) :

- courbes et ressorts (`bezier`, `springF`) → `src/renderer/companion/springs.ts`
- pistes des états du corps et des émotions → `behavior.ts`
- dessin du corps, des yeux, du halo et de la traînée → `draw.ts`

Puis l'outil natif des fenêtres et les calques (`windows.cs`, `world.ts`, `companion/window.ts`).
La bulle, la conversation et les outils viennent au V1 et au V2.
