# ARENA — UI Guidelines

> Version 1.0 · décembre 2026 · s'applique au menu, aux options, au HUD de partie et aux écrans de fin.
> Sources : logo ARENA (police **Titan One**), arène 1 « La Fonderie », et quatre références d'ambiance (voir §12).

---

## 1. Intention

ARENA est un duel **rapide, lisible et un peu cartoon**, joué à deux sur le même clavier.
L'interface doit avoir le **punch du logo** (volumes, contour épais, dégradé jaune → rouge) sans gêner l'action.

| Principe | En pratique |
|---|---|
| **Le logo est fort, l'interface est calme** | Titan One et les dégradés chauds sont réservés aux titres et aux moments forts (K.O., victoire). Le reste est sobre, sombre et net. |
| **Lisible à 2 m de l'écran** | Deux joueurs regardent le même écran, souvent de biais. Grandes tailles, forts contrastes, peu de texte. |
| **Un joueur = une couleur = un côté** | J1 bleu à gauche, J2 orange à droite. Cette règle ne se casse jamais. |
| **Clavier d'abord, souris aussi** | Tout se fait au clavier ; chaque action affiche sa touche (badge de touche). |
| **L'arène est le décor** | Les menus montrent l'arène floutée et la lueur du portail : le joueur est déjà « dans le jeu ». |

---

## 2. Couleurs

### 2.1 Marque (issues du logo)

| Jeton | Hex | Usage |
|---|---|---|
| `brand-yellow` | `#FFD31A` | Haut des lettres du logo, **focus / sélection** dans les menus, valeurs importantes |
| `brand-orange` | `#FF9A1A` | Milieu du dégradé, survol secondaire |
| `brand-red` | `#E8361E` | Bas du dégradé, alertes de marque |
| `brand-outline` | `#6B2E14` | Contour des titres, ombre portée des badges |
| `brand-outline-dark` | `#3A1708` | Second contour (extérieur) des titres |

Dégradé titre (vertical, haut → bas) : `#FFE14A 0 %` → `#FFB21F 45 %` → `#FF6A1A 70 %` → `#E8361E 100 %`.

### 2.2 Interface (fonds et texte)

Reprend la base de `DEFAULT_THEME` (`src/engine/ui.ts`) en la réchauffant légèrement vers l'ambiance « Fonderie ».

| Jeton | Hex / rgba | Usage |
|---|---|---|
| `ui-bg` | `#10131C` | Fond de secours sous le décor |
| `ui-panel` | `rgba(16,19,30,0.86)` | Panneaux, fenêtres de confirmation |
| `ui-panel-border` | `rgba(255,255,255,0.12)` | Filet des panneaux |
| `ui-line` | `rgba(255,211,26,0.35)` | Séparateurs et ornements (filet jaune fin) |
| `ui-text` | `#EEF1FB` | Texte principal |
| `ui-dim` | `#8791AD` | Texte secondaire, éléments inactifs |
| `ui-disabled` | `#4A5068` | Éléments désactivés |
| `ui-veil` | `rgba(4,5,9,α)` | Fondus entre écrans, voile de pause (α 0,55–0,7) |

### 2.3 Joueurs et jeu

| Jeton | Hex | Usage |
|---|---|---|
| `p1` / `p1-dark` / `p1-glow` | `#3AA0FF` / `#1B5FA8` / `#9FD2FF` | Joueur 1 : panneau gauche, barre de vie, balles, nom |
| `p2` / `p2-dark` / `p2-glow` | `#FFA133` / `#B3600F` / `#FFD29A` | Joueur 2 : panneau droit, barre de vie, balles, nom |
| `hp-ok` | `#3BE37A` | Vie > 50 % (option : la barre reste à la couleur du joueur, seul ce vert sert au texte « +PV ») |
| `hp-low` | `#FF3B4A` | Vie ≤ 25 % : clignotement lent de la barre |
| `damage` | `#FFFFFF` → `#FF3B4A` | Portion de vie perdue (traînée blanche puis rouge qui se résorbe) |
| `super` | `#B46CFF` | Jauge de super (violet : distinct des deux joueurs et du jaune du focus) |
| `danger` / `portal` | `#FF3B4A` | Portail, dégâts, confirmations destructives |

> ⚠️ **Conflit à surveiller** : l'orange du J2 est proche de l'orange de marque. Règle : dans les menus, le **focus est toujours jaune `brand-yellow`**, jamais orange. Pendant la partie, l'orange n'appartient qu'au J2.

### 2.4 Contraste

- Texte sur panneau : ratio ≥ 7:1 (`ui-text` sur `ui-panel` ✔).
- Texte `ui-dim` : seulement pour du texte ≥ 24 px.
- Ne jamais poser du texte jaune sur l'arène non voilée : toujours sur panneau ou avec contour.
- Bleu/orange sont distinguables pour les daltonismes courants ; on double toujours la couleur par la **position** (gauche/droite) et une **forme** (J1 rond, J2 triangle, comme `head` dans `config.ts`).

---

## 3. Typographie

### 3.1 Polices

| Rôle | Police | Graisse | Remarques |
|---|---|---|---|
| **Display** | **Titan One** | 400 (unique) | Logo, titres d'écran, compte à rebours, « K.O. », « VICTOIRE », chiffres du chrono |
| **Interface** | **Nunito** (ou Baloo 2) | 700 / 800 | Boutons, libellés, réglages, règles. Formes rondes qui s'accordent à Titan One et restent lisibles petit. |
| **Chiffres HUD** | Titan One | 400 | Chrono, numéros de manche, munitions — chiffres tabulaires simulés (largeur fixe par chiffre) |

- Les polices sont **embarquées** dans `public/assets/fonts/` (pas de chargement externe, le jeu reste un dossier statique). Attendre `document.fonts.load()` pendant l'écran de démarrage.
- Titan One n'a **qu'une graisse** : ne pas demander `900` (le navigateur simulerait un faux gras).
- Titan One **jamais en dessous de 36 px** (écran logique) ni pour un paragraphe.

### 3.2 Échelle (écran logique 2020 × 1120)

| Style | Police | Taille | Casse | Exemple |
|---|---|---|---|---|
| `display-xl` | Titan One | 160 | MAJ | Logo texte, « VICTOIRE » |
| `display-l` | Titan One | 110 | MAJ | Titre d'écran (« OPTIONS ») |
| `display-m` | Titan One | 72 | MAJ | Compte à rebours, « MANCHE 2 » |
| `display-s` | Titan One | 44 | MAJ | Chrono HUD, titres de section |
| `ui-l` | Nunito 800 | 40 | MAJ | Entrées du menu principal |
| `ui-m` | Nunito 700 | 30 | MAJ | Boutons, libellés de réglage |
| `ui-s` | Nunito 700 | 24 | Phrase | Aides, texte des règles |
| `ui-xs` | Nunito 700 | 20 | MAJ | Badges de touche, mentions de version |

Interlettrage : `+4 %` sur les titres de section en capitales (« AUDIO & VOIX »), `0` ailleurs.

### 3.3 Traitement des titres (style logo)

Les titres en Titan One reprennent la construction du logo, en couches :

1. Contour extérieur `brand-outline-dark`, épaisseur 14 % de la taille.
2. Contour intérieur `brand-outline`, épaisseur 8 %.
3. Extrusion : copie décalée de +6 % vers le bas, couleur `brand-red` assombri (`#A8240F`).
4. Remplissage : dégradé titre (§2.1).
5. Reflet : bande claire `rgba(255,255,255,0.25)` sur le tiers haut.

Ce traitement complet est réservé à `display-xl` et `display-l`. Pour `display-m` et `display-s` : remplissage uni + un seul contour.

> L'actuel `drawTitle()` (`src/demo/ui.ts`) utilise un dégradé bleu → blanc → orange. À remplacer par le traitement ci-dessus pour coller au logo ; le duo bleu/orange reste pour l'écran de fin, qui oppose les deux joueurs.

---

## 4. Grille et mise en page

- **Écran logique** : 2020 × 1120, mis à l'échelle sans déformation (bandes noires si besoin).
- **Partie** : arène carrée au centre, **panneau joueur de 250 px** de chaque côté (`CFG.screen.panel`).
- **Marges de sécurité** : 64 px sur les bords pour tout élément interactif ou texte important.
- **Unité d'espacement** : 8 px. Espacements utilisés : 8 · 16 · 24 · 32 · 48 · 64 · 96.
- **Coins** : panneaux 22 px, boutons 14 px, badges de touche 8 px.

### Placements types

| Écran | Disposition |
|---|---|
| Démarrage | Logo centré à 40 % de la hauteur, « Appuyez sur une touche » en bas (pulsation lente) |
| Menu principal | Logo en haut à gauche (largeur ≈ 720 px), liste alignée à droite, à 1/3 du bas — à la manière de la réf. 4 |
| Options et sous-écrans | Titre en haut à gauche, onglets en haut à droite, contenu centré dans une colonne de 1100 px max |
| Pause | Voile + panneau centré 720 px, trois entrées |
| Fin de partie | Bandeau du vainqueur pleine largeur, scores des deux joueurs en dessous, actions en bas à droite |

---

## 5. Composants

### 5.1 Entrée de menu (liste)

Inspiration : liste à droite avec ligne de surbrillance (réf. 4) et boutons encadrés sobres (réf. 3).

| État | Rendu |
|---|---|
| Repos | Texte `ui-m`/`ui-l` `ui-text`, aligné à droite, pas de fond |
| **Focus** (clavier ou survol) | Bande horizontale en dégradé `rgba(255,211,26,0)` → `rgba(255,211,26,0.22)` sur toute la largeur de la liste ; texte `brand-yellow` ; **marqueur losange** ◆ jaune à gauche du texte ; décalage du texte de −12 px vers la gauche |
| Appui | Texte blanc, flash de la bande à 0,4 d'opacité, 80 ms |
| Désactivé | `ui-disabled`, sauté par la navigation (`nextIndex`) |
| Destructif (QUITTER, RECOMMENCER) | Focus en `danger` au lieu de jaune |

Sous la liste : un **filet fin** `ui-line` puis la barre d'aide (§5.6).

### 5.2 Bouton

Pour les fenêtres de confirmation et l'écran de fin.

- Hauteur 64 px, padding horizontal 32 px, coin 14 px.
- Repos : fond `rgba(255,255,255,0.06)`, filet `ui-panel-border`, texte `ui-m`.
- Focus : fond `brand-yellow`, texte `brand-outline-dark`, ombre `0 6px 0 brand-outline` (bouton « en relief » comme les lettres du logo). Échelle 1,04.
- Bouton principal d'un groupe : à droite, et focus par défaut **sauf** pour une action destructive (le focus va sur ANNULER).

### 5.3 Onglets

Inspiration : onglets en haut à droite avec touches de changement (réf. 1).

```
                                   [Q]  RÉGLAGES │ COMMANDES │ RÈGLES  [E]
```

- Onglet actif : fond `brand-yellow`, texte `brand-outline-dark`, coin 8 px.
- Onglets inactifs : texte `ui-dim`, séparés par une barre oblique fine.
- Badges de touche de part et d'autre (Q / E, ou A / E selon la disposition détectée — afficher la touche **physique** réelle).

### 5.4 Curseur (volume, etc.)

- Rail 6 px, `rgba(255,255,255,0.18)`, partie remplie `brand-yellow`.
- Poignée : rectangle 10 × 28 px blanc, coin 3 px ; au focus, halo jaune 12 px.
- Valeur à droite du rail, `ui-m`, largeur fixe (« 100 % » ne doit pas faire bouger la mise en page).
- Pas de 10 %, ← → au clavier, clic/glisser à la souris.

### 5.5 Case à cocher / interrupteur

- Carré 32 px, filet 3 px `brand-yellow` ; coché : coche épaisse jaune (réf. 1).
- Libellé à droite, toute la ligne est cliquable et focusable.
- Interrupteur (plein écran, son coupé) : pilule 64 × 32, piste jaune quand actif.

### 5.6 Badge de touche et barre d'aide

Inspiration : badges « ESCAPE BACK » (réf. 1) et barre « Ⓑ Retour Ⓐ Valider » (réf. 4).

- Badge : rectangle coin 8 px, fond `#EEF1FB`, texte `ui-xs` `#10131C`, ombre basse `0 4px 0 #8791AD` (touche de clavier).
- Largeur minimale 40 px ; les touches longues (ÉCHAP, ENTRÉE, MAJ) s'élargissent.
- Badges **colorés par joueur** dans les panneaux de partie et l'écran Commandes : fond `p1` ou `p2`, texte blanc.
- **Barre d'aide** en bas à droite de chaque menu : `[Échap] Retour   [Entrée] Valider`, `ui-s`, `ui-dim`.

### 5.7 Panneau et fenêtre de confirmation

- Panneau : `drawPanel()` existant (fond `ui-panel`, filet, ombre 40 px).
- **Ornement de titre** (réf. 2) : titre de section en capitales encadré de deux filets `ui-line` terminés par un petit losange :
  `◆───────  AUDIO & VOIX  ───────◆`
- Confirmation : titre `display-s`, une phrase `ui-s`, deux boutons. Voile `ui-veil` 0,6 derrière.

---

## 6. HUD de partie

Inspiration principale : HUD de la réf. 2 (losanges, barres segmentées, traînée de dégâts), simplifié pour un duel local.

### 6.1 Panneaux latéraux (250 px)

Ordre de haut en bas, identique et **en miroir** pour les deux joueurs (J1 aligné à gauche, J2 aligné à droite) :

1. **Portrait** animé dans un cadre en losange, filet couleur du joueur.
2. **Nom** (`ui-m`, couleur du joueur) + forme du joueur (● J1, ▲ J2).
3. **Manches gagnées** : 3 losanges ◇ ; gagnée = losange plein couleur du joueur avec lueur.
4. **Vie** : barre verticale ou horizontale large (≥ 24 px), **découpée en 4 segments de 25 PV** (= un tir), chiffre « 75 » à côté en Titan One.
5. **Munitions** : 3 balles en icônes ; vide = contour seul ; la balle en recharge se remplit de bas en haut.
6. **Super** : losange `super` qui se remplit ; prêt = pulsation + éclat + badge de touche qui s'allume.
7. **Touches** : badges colorés (Bouger / Tirer / Super), `ui-xs`.

### 6.2 Barre de vie

- Couleur de la barre = couleur du joueur ; fond `rgba(0,0,0,0.5)`, filet 2 px `p-dark`.
- **Traînée de dégâts** : la portion perdue reste visible en blanc 120 ms, devient `danger`, puis se résorbe en 400 ms.
- ≤ 25 PV : clignotement doux (1 Hz) entre la couleur du joueur et `hp-low`.
- Invulnérabilité d'apparition : barre semi-transparente + liseré blanc animé.

### 6.3 Haut de l'arène

- **Chrono** centré, `display-s` Titan One dans un losange sombre ; < 10 s : passe en `danger` et grossit légèrement à chaque seconde.
- Bouton ❚❚ à droite du chrono (cliquable, 48 px).
- Indicateurs **au-dessus des personnages** : aucun texte permanent ; seulement les chiffres de dégâts flottants (`-25`, Titan One 36 px, contour noir, montée + fondu 0,6 s).

### 6.4 Lisibilité en jeu

- Rien d'interactif ne recouvre l'arène pendant l'action.
- Balles de chaque joueur dans sa couleur, avec cœur blanc et lueur (`p-glow`) : visibles sur le sol rouille comme sur le portail.
- Le portail est rouge ; aucun autre élément de HUD n'utilise le rouge pur pendant la partie, sauf dégâts et danger.

---

## 7. Écrans

### 7.1 Démarrage (2,5 s)
Fond noir → arène floutée qui apparaît ; logo ARENA qui « tombe » (échelle 1,3 → 1, rebond) ; braises ; « Appuyez sur une touche » en `ui-m` qui pulse. Chargement des polices et images en parallèle.

### 7.2 Menu principal
Arène floutée + portail qui respire + braises (`drawMenuBackground`). Logo en haut à gauche. Liste à droite : **JOUER · OPTIONS · QUITTER**. Version en bas à gauche (`ui-xs`, `ui-dim`).

### 7.3 Options
Titre « OPTIONS » (`display-l`, traitement logo). Onglets **RÉGLAGES · COMMANDES · RÈGLES** (§5.3).
- **Réglages** : sections ornées « AUDIO » et « AFFICHAGE », lignes libellé à gauche / contrôle à droite, alignées sur une même colonne (réf. 1).
- **Commandes** : deux colonnes, J1 (bleu) et J2 (orange), une ligne par action ; ligne en attente de touche : badge vide qui clignote + « Appuyez sur une touche… » ; doublon refusé : secousse horizontale 200 ms + message `danger`.
- **Règles** : texte `ui-s`, colonne 1000 px, défilement molette / flèches, petites illustrations (balle, losange de super, portail).

### 7.4 Compte à rebours
« 3 · 2 · 1 » en `display-xl` traitement logo, chaque chiffre arrive en échelle 1,6 → 1 ; « COMBAT ! » en jaune, puis disparition rapide.

### 7.5 Pause
Partie figée, voile 0,6, panneau centré : **CONTINUER · RECOMMENCER · MENU**. Reprise : compte à rebours de 3 s.

### 7.6 Fin de manche / fin de partie
- Fin de manche : « K.O. » ou « TEMPS ! » en `display-xl`, puis le losange de manche du gagnant se remplit avec un éclat.
- Fin de partie : fond teinté de la couleur du vainqueur (dégradé 20 %), « JOUEUR 1 GAGNE » (titre en couleur du joueur + contour logo), récapitulatif des manches, boutons **REVANCHE** (focus par défaut) et **MENU**.

---

## 8. Iconographie

- **Forme signature : le losange** ◆ (réf. 2). Il sert pour le marqueur de focus, les manches, le super, le chrono, les cadres de portrait et les ornements.
- Icônes **pleines, simples, contour épais** (3 px à 48 px), lisibles en silhouette, cohérentes avec le style dessiné de l'arène.
- Tailles : 24 · 32 · 48 · 64 px.
- Couleur : blanc par défaut ; couleur du joueur quand l'icône lui appartient ; jaune uniquement pour le focus.
- Icônes de jeu de base : balle, super, cœur/vie, chrono, portail, caisse (abri), pause, son, plein écran.

---

## 9. Animation et retours

| Événement | Animation | Durée |
|---|---|---|
| Changement d'écran | Fondu au noir (déjà dans `Nav`) | sortie 0,16 s · entrée 0,22 s |
| Focus d'une entrée | Bande qui glisse + losange qui apparaît (ease-out) | 120 ms |
| Validation | Flash + léger enfoncement (échelle 0,96 → 1) | 80 ms |
| Ouverture d'un panneau | Échelle 0,94 → 1 + fondu | 180 ms |
| Titre d'écran | Chute légère avec rebond | 350 ms |
| Super prêt | Pulsation 1,0 ↔ 1,08 + éclats | boucle 0,8 s |
| Touché | Barre qui tremble 2 px + traînée de dégâts | 120 + 400 ms |

- Courbes : `ease-out` pour les entrées, `ease-in` pour les sorties, rebond seulement pour titres et moments forts.
- Toute animation de menu doit pouvoir être interrompue : une touche pressée pendant une animation agit immédiatement.
- Respecter `prefers-reduced-motion` : supprimer secousses, rebonds et braises, garder les fondus.

### Son d'interface
Chaque interaction a un son court : déplacement du focus (tic sec), validation (clac métallique, cohérent avec la Fonderie), retour (son plus grave), refus (buzz court). Volume d'interface ≈ 60 % du volume des effets.

---

## 10. Rédaction

- **Français**, phrases courtes, verbes à l'infinitif sur les boutons : JOUER, CONTINUER, RECOMMENCER.
- Boutons et entrées de menu **en capitales** ; aides et règles en casse normale.
- Toujours nommer la touche réelle (`Entrée`, `Échap`, `Z` ou `W` selon le clavier détecté).
- Pas de jargon technique dans l'interface joueur (les écrans F3/F4/F6 sont des outils de développement, hors charte).

---

## 11. Accessibilité

- Navigation complète au clavier, focus **toujours visible**, ordre logique de haut en bas.
- Cibles souris ≥ 64 px de haut dans les menus.
- Information jamais portée par la couleur seule (position, forme, texte).
- Son coupable partout (`M`), sous-titres non nécessaires (pas de voix) mais tout retour sonore important a un équivalent visuel.
- Pause automatique à la perte de focus de la fenêtre (déjà en place).

---

## 12. Références d'ambiance

| # | Référence | Ce qu'on en retient | Ce qu'on n'en garde pas |
|---|---|---|---|
| 1 | Écran de réglages de type aventure (fond paysage, accent jaune) | Titre + onglets en haut, badges de touche Q/E et ÉCHAP, sections centrées, cases et curseurs jaunes, colonne libellé/valeur | Police fine : ARENA est plus épais et cartoon |
| 2 | Planche HUD d'un MOBA (fond sombre, néons) | Losange comme forme signature, barres segmentées, traînée de dégâts, distinction allié/ennemi par couleur, ornements de titres de section | Densité d'informations : duel local = HUD minimal |
| 3 | Écran titre d'un jeu de forêt sombre | Décor sombre et atmosphérique derrière le menu, boutons encadrés simples et centrés | Contraste faible des boutons |
| 4 | Écran titre d'un jeu d'aventure en monde ouvert | Liste de menu à droite, bande de surbrillance avec icône, filet + barre d'aide en bas à droite | Le logo, l'univers et les illustrations de ce jeu : référence de mise en page uniquement |

Ces références guident la **mise en page et le ressenti** ; aucun élément graphique, logo ni illustration n'en est repris.

---

## 13. Jetons pour le code

À placer dans `src/demo/ui.ts` (remplace `THEME = { ...DEFAULT_THEME }`) :

```ts
export const THEME: UiTheme = {
  bg: '#10131c',
  panel: 'rgba(16,19,30,0.86)',
  panelBorder: 'rgba(255,255,255,0.12)',
  text: '#eef1fb',
  dim: '#8791ad',
  accent: '#ffd31a',   // focus des menus = jaune du logo
  accent2: '#ff9a1a',
  danger: '#ff3b4a',
  font: '"Nunito", system-ui, "Segoe UI", sans-serif',
};

export const BRAND = {
  yellow: '#ffd31a',
  orange: '#ff9a1a',
  red: '#e8361e',
  outline: '#6b2e14',
  outlineDark: '#3a1708',
  extrude: '#a8240f',
  titleGradient: ['#ffe14a', '#ffb21f', '#ff6a1a', '#e8361e'],
  displayFont: '"Titan One", "Nunito", sans-serif',
  super: '#b46cff',
} as const;
```

Les couleurs des joueurs restent dans `PLAYERS` (`src/demo/config.ts`) : une seule source de vérité.

---

## 14. Checklist avant d'intégrer un écran

- [ ] Titan One uniquement pour les titres/chiffres, ≥ 36 px.
- [ ] Focus jaune visible, navigation clavier testée (↑ ↓ ← → Entrée Échap) et souris.
- [ ] Barre d'aide avec les vraies touches.
- [ ] J1 bleu à gauche, J2 orange à droite, en miroir.
- [ ] Rien d'interactif hors des marges de 64 px.
- [ ] Animations interruptibles, version sans mouvement vérifiée.
- [ ] Textes en français, boutons en capitales.
