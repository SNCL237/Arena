"""Grille de collision de l'arène large (arene1-large.jpg, 2000 × 1120, cases de 20 px).

Les obstacles du quart haut-gauche reprennent ceux mesurés sur l'arène d'origine
(tools/arena-grid/grid.py), recalés sur l'image élargie : même échelle (hauteur 1138 → 1120),
puis décalés selon le côté de la couture (voir build.py). S'y ajoute l'îlot de caisses
de l'extension. Produit le quart à copier dans src/demo/arenes/arene1.ts et overlay.png.

Usage : python tools/arena-wide/grid.py
"""
import os

from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
IMG = os.path.join(ROOT, 'public', 'assets', 'arenes', 'arene1-large.jpg')
OUT = os.path.dirname(os.path.abspath(__file__))

W, H, T = 2000, 1120, 20
COLS, ROWS = W // T, H // T
K = 1120 / 1138          # échelle de l'image d'origine vers 1120 px de haut
CROP, EXT, SEAM = 25, 450, 330


def mx(x):
    """Abscisse de l'image d'origine → image large."""
    xr = x * K
    return xr - CROP if xr < SEAM else xr + EXT - CROP


def rect(x0, y0, x1, y1):
    return (mx(x0), y0 * K, mx(x1), y1 * K)


CX, CY = W / 2, H / 2
# Quart haut-gauche, en pixels de l'image d'origine (mêmes mesures que tools/arena-grid/grid.py).
WALLS = [
    (0, 0, mx(100), CY + 1),                  # bordure gauche (tuyaux)
    (0, 0, CX + 1, 62 * K),                   # bordure haute
    rect(100, 62, 192, 112),                  # tuyaux du coin
    rect(270, 55, 470, 72),                   # gros tuyaux du haut (prolongés sur l'extension)
    rect(100, 290, 146, 569),                 # tuyaux verticaux à gauche
]
CRATES = [
    rect(192, 70, 240, 130),
    rect(222, 95, 275, 180),
    rect(88, 172, 158, 232),
    rect(90, 225, 175, 290),
    rect(352, 242, 445, 325),                 # tas de caisses haut (près du portail)
    rect(222, 374, 335, 496),                 # tas de caisses gauche
    (478, 458, 562, 548),                     # îlot ajouté dans l'extension
]
PORTAL_R = 126 * K
SPAWN = (mx(190), 180 * K)


def cover(rects, c, r):
    n = 0
    for i in range(4):
        for j in range(4):
            x = c * T + (i + 0.5) * T / 4
            y = r * T + (j + 0.5) * T / 4
            if any(x0 <= x < x1 and y0 <= y < y1 for (x0, y0, x1, y1) in rects):
                n += 1
    return n / 16


def main():
    grid = []
    for r in range(ROWS // 2):
        row = []
        for c in range(COLS // 2):
            x, y = (c + 0.5) * T, (r + 0.5) * T
            if cover(WALLS, c, r) >= 0.5:
                ch = '#'
            elif cover(CRATES, c, r) >= 0.5:
                ch = 'C'
            elif (x - CX) ** 2 + (y - CY) ** 2 <= PORTAL_R ** 2:
                ch = 'P'
            else:
                ch = '.'
            row.append(ch)
        grid.append(row)
    grid[int(SPAWN[1] // T)][int(SPAWN[0] // T)] = 'S'
    quarter = [''.join(r) for r in grid]
    full = [q + q[::-1] for q in quarter]
    full = full + full[::-1]
    with open(os.path.join(OUT, 'quarter.txt'), 'w') as f:
        f.write('\n'.join(quarter))
    im = Image.open(IMG).convert('RGBA')
    ov = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    col = {'#': (0, 255, 120, 90), 'C': (255, 220, 0, 110), 'P': (255, 0, 60, 90), 'S': (0, 160, 255, 160)}
    for r, line in enumerate(full):
        for c, ch in enumerate(line):
            if ch in col:
                d.rectangle([c * T, r * T, c * T + T - 1, r * T + T - 1], fill=col[ch], outline=(255, 255, 255, 60))
    Image.alpha_composite(im, ov).convert('RGB').save(os.path.join(OUT, 'overlay.png'))
    print('\n'.join(quarter))
    print(f'portail : centre ({CX:.0f}, {CY:.0f}), rayon {PORTAL_R:.0f}')


if __name__ == '__main__':
    main()
