# ARENA

Jeu de tir 2D en arène, vue de dessus, pour 2 joueurs sur le même clavier. TypeScript + Vite, aucune dépendance à l'exécution.

Ce dépôt contient l'**étape 1** de la feuille de route (bibliothèque de base) et un duel jouable construit dessus.

## Lancer

```bash
npm install
npm run dev        # jeu sur http://localhost:5173
npm run build      # vérifie les types puis produit dist/ (dossier statique)
npm test           # 45 tests (collisions, cartes, entrées, interface, réglages…)
```

Ajouter `?seed=123` à l'adresse fixe le hasard pour rejouer une situation.

## Jouer

| | Joueur 1 | Joueur 2 |
|---|---|---|
| Bouger | Z Q S D (touches WASD) | Flèches |
| Tirer | F | Entrée |
| Super | G | Maj droite |

**Manettes PS4 (DualShock 4) et Xbox** : la 1re manette branchée va au joueur 1, la 2e au joueur 2 (clavier et manette marchent en même temps).

| Manette | PS4 | Xbox |
|---|---|---|
| Bouger | stick gauche ou croix | stick gauche ou croix |
| Tirer | R2 | RT |
| Super | R1 | RB |
| Pause | Options | Menu |
| Menus | croix / stick, × valider, ○ retour, L1 / R1 onglets | croix / stick, A valider, B retour, LB / RB onglets |

- Le navigateur ne montre une manette qu'après un premier appui sur l'un de ses boutons. Vibration quand on est touché ou éliminé (Chrome, Edge).

- **Tirer** : le tir part à l'appui, dans la direction où va le joueur (8 directions), **sans s'arrêter** : on peut tirer en marchant ou en courant. Une ligne discrète montre la direction du tir et son rebond.
- Trois charges, rechargées une à une. Les tirs rebondissent une fois ; deux tirs adverses qui se croisent s'annulent.
- Le **super** (éventail de cinq balles) est prêt après **3 balles qui touchent** l'adversaire ; être touché fait aussi avancer la jauge.
- Premier à 3 manches. Une manche dure 99 s ; à la fin du temps, plus de vie gagne.
- **Échap**, **P** ou **Options / Menu** à la manette : pause. La partie se met aussi en pause toute seule si la fenêtre perd le focus.
- `M` coupe le son partout · `F3` stats · `F4` zones de collision · `F6` test de charge (300 balles).

## Parcours du joueur

```
DÉMARRAGE (2,5 s, chargement pendant ce temps) → MENU PRINCIPAL
  ├─ JOUER → partie ⇄ PAUSE (CONTINUER · RECOMMENCER · MENU) → fin : REVANCHE · MENU
  ├─ OPTIONS (trois onglets, Q / E ou clic ; Échap revient au menu)
  │    ├─ RÉGLAGES   volume (0–100 %, pas de 10), couper le son, plein écran — sauvegardés
  │    ├─ COMMANDES  CLAVIER ou MANETTE : commandes des deux joueurs, modifiables (doublons refusés), choix de la manette de chaque joueur, par défaut, test du clavier / des manettes
  │    └─ RÈGLES     règles de la version actuelle, chiffres lus dans config.ts
  └─ QUITTER (confirmation ; si le navigateur garde l'onglet : écran « Merci d'avoir joué »)
```

- Tous les menus se pilotent **au clavier** (↑ ↓ ou Z/S, ← → pour régler, Entrée/Espace pour valider, Échap pour revenir) **et à la souris** (survol, clic, molette dans les règles).
- Un appui ou un clic passe l'écran de démarrage.
- CONTINUER relance la partie après un compte à rebours de 3 s ; RECOMMENCER et MENU demandent confirmation.
- Le plein écran choisi est rétabli au premier geste du joueur (les navigateurs l'exigent).
- Habillage : `docs/UI-GUIDELINES.md` (couleurs, polices Titan One et Nunito, composants) ; maquettes Figma dans `design/`.
- Logo et illustrations des menus : `public/assets/ui/`. Polices embarquées via `@fontsource` (aucun chargement externe).

## Sons

- Dossier `public/assets/sons/`, rangé par usage. Déclaration dans `src/demo/sounds.ts`.
- Musique : `fond sonore/hors-jeux/` dans les menus, `fond sonore/en-jeux/` pendant la partie. Morceaux mélangés, enchaînés en boucle, fondu au changement d'écran, pause quand l'onglet est caché. Même volume (Options › Réglages) et même coupure (M) que les effets ; la musique est un peu plus basse que les effets (`MusicPlayer.level`).
- Effets de jeu (`effets sonores/game_sfx/`) : tir, recharge complète (chargeur de nouveau plein), impact sur un joueur, impact sur un mur ou une caisse (et ricochet), élimination (`mort.wav`, partie forte de 2,6 s avec fondu), bruits de pas en boucle tant que le joueur bouge (plus rapides en course, coupés en pause).
- Interface (`effets sonores/interfaces_ui/`) : `ouverture_modal.wav` pour valider un bouton et, plus court et plus bas, pour chaque changement de sélection (clavier ou survol) ; `fermeture_modal.wav` pour revenir, annuler ou fermer une fenêtre.
- Les réglages de chaque fichier (volume, début, durée, fondu) sont dans `SAMPLES`. Les autres effets (compte à rebours, super, portail…) restent synthétisés ; si un fichier manque, la recette synthétique du même nom prend le relais.

## Arène 1 : La Fonderie

- Décor : `public/assets/arenes/arene1-large.jpg`, plein écran (2000 × 1120, affiché sur tout l'écran). Construit depuis votre image `arene1.jpg` par `python tools/arena-wide/build.py` : l'arène est coupée à gauche et à droite en contournant les objets, puis élargie avec du sol et des murs repris de l'image, et deux îlots de caisses de chaque côté.
- Obstacles : `src/demo/arenes/arene1.ts`, une grille de texte (cases de 20 px, 100 × 56), générée par `python tools/arena-wide/grid.py` (aperçu : `tools/arena-wide/overlay.png`), dont on ne décrit que le quart haut-gauche, reflété pour une symétrie parfaite. `#` murs et tuyaux, `C` caisses et fûts (abris : bloquent joueurs et tirs), `P` portail, `S` trappes d'apparition. Flaques vertes, fûts du décor, chaînes et anneau de tuyaux bas : simple décor.
- Portail rouge : on peut y entrer, mais il retire **3 points de vie** à l'entrée, puis 3 à chaque seconde passée dedans (`portal` dans `config.ts`).
- `F4` affiche la grille par-dessus l'image (vert : murs, jaune : caisses, rouge : portail).
- Ancien outil de grille (arène carrée d'origine) : `tools/arena-grid/`.
- Écran : l'arène occupe tout l'écran. Chrono en haut au centre ; jauge circulaire de chaque joueur dans les coins du bas, aux proportions de la jauge de Brawlhalla (`src/demo/hud.ts`) : tête du Commando, demi-lune de vie (rouge sous 25 PV, traînée blanche après un coup), arc violet du super, 3 pastilles de munitions, chiffre des manches gagnées.

## Personnage : le Commando (sprites)

Les deux joueurs sont des Commandos animés : **bleu** pour le joueur 1, **orange** pour le joueur 2 (réglage `sprite` dans `src/demo/config.ts`, au choix parmi bleu, orange, vert, violet, rouge).

- Planches et métadonnées : `public/assets/commando/` (`commando_<couleur>.png`, `commando_animations.json`, effets séparés).
- Commando bleu (J1) : `commando_bleu.png` est généré depuis la planche dessinée `Planche de sprites du Commando bleu.png` par `python tools/commando-bleu/build.py` (repérage des personnages, classement par direction, symétrie pour les directions manquantes, mise à la grille de 96 px). Relancer le script après toute retouche de la planche.
- Lecture générique des planches : `src/engine/sprites.ts` (chargement, `SpriteAnimator`, direction à 8 sens).
- Choix de l'animation selon l'état du joueur : `src/demo/commando.ts`. Attente, marche ou course selon la vitesse (8 directions), visée quand la touche de tir est maintenue, tir, super, touché, clic à vide, mort (le corps reste au sol), victoire et défaite en fin de manche, réapparition au début de chaque manche. Un tir pendant un déplacement combine les jambes (direction du déplacement) et le buste (direction du tir).
- Taille d'affichage : `player.spriteScale`. `F3` affiche l'animation jouée par chaque joueur.

## Structure

```
src/engine/    bibliothèque générique (aucune règle propre à ARENA)
  core.ts        boucle à pas fixe, scènes, pause, ralenti, arrêt sur image
  renderer.ts    résolution logique fixe, caméra, secousse, zoom, flash
  input.ts       actions, réaffectation, refus des doublons, sauvegarde (clavier et manettes)
  gamepad.ts     manettes PS4 / Xbox : lecture, noms des boutons, vibration
  entities.ts    monde d'entités par catégories
  collision.ts   cercles/rectangles, balayage des projectiles, grille de recherche
  tilemap.ts     arènes décrites en texte, glissement le long des murs, tirs
  sprites.ts     spritesheets : chargement, lecture des animations
  ui.ts          interface générique : boutons, listes, curseur, interrupteur, confirmation, défilement
  events.ts  random.ts  math.ts  effects.ts  audio.ts  debug.ts
src/demo/      le jeu : config.ts (valeurs d'équilibrage), arena.ts, play.ts (partie + pause), commando.ts,
               settings.ts (réglages sauvegardés, plein écran), ui.ts (thème, polices, illustrations, composants des menus, onglets)
src/demo/scenes/  splash, menu (+ quitter), settings (réglages), controls (commandes), rules (règles)
tests/         tests unitaires de la bibliothèque
```

Le jeu ne parle qu'à la bibliothèque ; seule la bibliothèque parle au navigateur.

## Écarts avec le dossier de conception v0.2

- **TypeScript compilé par Vite** au lieu de JavaScript sans compilation (demande du projet). Le résultat reste un dossier statique, sans dépendance à l'exécution.
- **Touches par position physique** : ZQSD (AZERTY) et WASD (QWERTY) sont les mêmes touches du clavier, donc une seule disposition par défaut sert aux deux ; seul l'affichage s'adapte au clavier.
- Les modules Effets et Audio, prévus plus tard, sont déjà là car le duel en a besoin pour être agréable. Rebond des tirs : activé dans le duel pour la démonstration (dans le dossier, il vient avec le powerup Ricochet).
