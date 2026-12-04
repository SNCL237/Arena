# Générateur de grille d'arène

`grid.py` transforme les obstacles mesurés sur l'image (rectangles en pixels de l'image, quart haut-gauche) en grille de collision, et produit `overlay.png` pour vérifier l'alignement.

    python3 tools/arena-grid/grid.py public/assets/arenes/arene1.jpg

Copier ensuite le quart affiché dans `src/demo/arenes/arene1.ts` (`ARENE1_QUARTER`). En jeu, `F4` montre la grille par-dessus l'image.
