"""Génère la grille de collision de l'arène 1 à partir des obstacles mesurés sur l'image.
Les formes sont décrites pour le quart haut-gauche (pixels de l'image) puis reflétées."""
import sys
from PIL import Image, ImageDraw
IMG_W, IMG_H = 1170, 1138
COLS, ROWS, T = 76, 56, 20           # monde : 1520 x 1120 (image élargie de 31 %)
CX, CY = IMG_W / 2, IMG_H / 2
# Murs et objets solides du quart haut-gauche : (x0, y0, x1, y1) en pixels d'image
WALLS = [
    (0, 0, 100, CY + 1),          # bordure gauche (tuyaux)
    (0, 0, CX + 1, 62),           # bordure haute
    (100, 62, 192, 112),          # tuyaux du coin
    (270, 55, 470, 72),           # gros tuyaux du haut
    (100, 290, 146, CY + 1),      # tuyaux verticaux à gauche
]
CRATES = [
    (192, 70, 240, 130),          # caisse au-dessus de la trappe
    (222, 95, 275, 180),          # fûts près de la trappe
    (88, 172, 158, 232),          # caisse à gauche de la trappe
    (90, 225, 175, 290),          # fûts sous la caisse
    (352, 242, 445, 325),         # tas de caisses haut
    (222, 374, 335, 496),         # tas de caisses gauche
]
PORTAL_R = 126                    # rayon de la zone du portail (pixels d'image)
SPAWN = (190, 180)                # trappe du coin

def mirrored(rects):
    out = []
    for (x0, y0, x1, y1) in rects:
        for mx in (False, True):
            for my in (False, True):
                a0, a1 = (IMG_W - x1, IMG_W - x0) if mx else (x0, x1)
                b0, b1 = (IMG_H - y1, IMG_H - y0) if my else (y0, y1)
                out.append((a0, b0, a1, b1))
    return out

walls, crates = mirrored(WALLS), mirrored(CRATES)
sx, sy = IMG_W / (COLS * T), IMG_H / (ROWS * T)   # monde -> image
def cover(rects, c, r):
    n = 0
    for i in range(4):
        for j in range(4):
            x = (c * T + (i + 0.5) * T / 4) * sx
            y = (r * T + (j + 0.5) * T / 4) * sy
            if any(x0 <= x < x1 and y0 <= y < y1 for (x0, y0, x1, y1) in rects): n += 1
    return n / 16
grid = []
for r in range(ROWS // 2):
    row = ''
    for c in range(COLS // 2):
        x, y = (c + 0.5) * T * sx, (r + 0.5) * T * sy
        if cover(walls, c, r) >= 0.5: ch = '#'
        elif cover(crates, c, r) >= 0.5: ch = 'C'
        elif (x - CX) ** 2 + (y - CY) ** 2 <= PORTAL_R ** 2: ch = 'P'
        else: ch = '.'
        row += ch
    grid.append(list(row))
# point d'apparition : case de la trappe
sc, sr = int(SPAWN[0] / sx / T), int(SPAWN[1] / sy / T)
grid[sr][sc] = 'S'
quarter = [''.join(r) for r in grid]
full = [q + q[::-1] for q in quarter]
full = full + full[::-1]
open('tools/arena-grid/quarter.txt', 'w').write('\n'.join(quarter))
# vérification visuelle
im = Image.open(sys.argv[1] if len(sys.argv) > 1 else 'public/assets/arenes/arene1.jpg').convert('RGBA').resize((COLS * T, ROWS * T), Image.LANCZOS)
ov = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
col = {'#': (0, 255, 120, 90), 'C': (255, 220, 0, 100), 'P': (255, 0, 60, 90), 'S': (0, 160, 255, 160)}
for r, line in enumerate(full):
    for c, ch in enumerate(line):
        if ch in col: d.rectangle([c * T, r * T, c * T + T - 1, r * T + T - 1], fill=col[ch], outline=(255, 255, 255, 60))
Image.alpha_composite(im, ov).convert('RGB').save('tools/arena-grid/overlay.png')
print('\n'.join(quarter))
