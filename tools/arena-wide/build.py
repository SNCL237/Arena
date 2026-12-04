"""Élargit l'arène « La Fonderie » au format plein écran (monde de 2000 × 1120 px, 100 × 56 cases).

L'image d'origine est presque carrée. On la coupe à gauche et à droite le long d'une
ligne qui contourne les objets (couture de moindre énergie), puis on comble l'écart avec
du carrelage et des murs reconstitués à partir de zones propres de l'image, alignés sur
la grille du carrelage (75 px). Deux îlots de caisses copiés de l'arène servent d'abris.

Usage : python tools/arena-wide/build.py [sortie.png]
"""
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'public', 'assets', 'arenes', 'arene1.jpg')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'public', 'assets', 'arenes', 'arene1-large.jpg')

W, H = 2000, 1120
TILE = 75
GRID_X0, GRID_Y0 = 275, 175       # une ligne du carrelage (repérée sur l'image à 1120 px de haut)
EXT = 6 * TILE                    # largeur ajoutée de chaque côté (multiple de la case)
WALL_TOP, WALL_BOTTOM = 92, 1030  # bandes de mur en haut et en bas
FLOOR_DONOR = (500, 175)          # bloc de 2 × 2 cases de sol propre
WALL_DONOR_X = 480                # tronçon de mur répétable
CRATES = (350, 175)               # bloc de 2 × 2 cases avec un îlot de caisses

src = Image.open(SRC).convert('RGB')
src = src.resize((round(src.width * H / src.height), H), Image.LANCZOS)
A = np.asarray(src).astype(np.int16)
w = src.width


def seam(x_lo, x_hi):
    """Couture verticale de moindre énergie entre x_lo et x_hi (programmation dynamique)."""
    g = A.mean(axis=2)
    e = np.abs(np.gradient(g, axis=1)) + np.abs(np.gradient(g, axis=0))
    e = e[:, x_lo:x_hi]
    cost = e.copy()
    for y in range(1, H):
        prev = cost[y - 1]
        left = np.r_[np.inf, prev[:-1]]
        right = np.r_[prev[1:], np.inf]
        cost[y] += np.minimum(np.minimum(left, prev), right)
    xs = np.zeros(H, dtype=int)
    xs[-1] = int(np.argmin(cost[-1]))
    for y in range(H - 2, -1, -1):
        x = xs[y + 1]
        lo, hi = max(0, x - 1), min(cost.shape[1], x + 2)
        xs[y] = lo + int(np.argmin(cost[y, lo:hi]))
    return xs + x_lo


def fill_pixel(x_abs, y):
    """Pixel de remplissage à la position absolue (repère de l'image d'origine)."""
    if y < WALL_TOP or y >= WALL_BOTTOM:
        dx = WALL_DONOR_X + (x_abs - GRID_X0) % (2 * TILE)
        return A[y, dx]
    dx = FLOOR_DONOR[0] + (x_abs - GRID_X0) % (2 * TILE)
    dy = FLOOR_DONOR[1] + (y - GRID_Y0) % (2 * TILE)
    return A[dy, dx]


def local_mean(y, x0, x1):
    y0, y1 = max(0, y - 30), min(H, y + 30)
    return A[y0:y1, max(0, x0):min(w, x1)].reshape(-1, 3).mean(axis=0)


def fill_band(y, a, start_mean, end_mean):
    """Remplissage d'une ligne, teinté pour passer en douceur de la lumière d'un bord à l'autre."""
    px = np.array([fill_pixel(a + t, y) for t in range(EXT)], dtype=float)
    donor_mean = px.mean(axis=0) + 1e-3
    k = np.linspace(0, 1, EXT)[:, None]
    gain = ((1 - k) * start_mean + k * end_mean) / donor_mean
    return px * gain


def main():
    sl = seam(300, 360)
    sr = seam(w - 360, w - 300)
    wide = w + 2 * EXT
    out = np.zeros((H, wide, 3), dtype=float)
    for y in range(H):
        a, b = sl[y], sr[y]
        out[y, :a] = A[y, :a]
        out[y, a:a + EXT] = fill_band(y, a, local_mean(y, a - 60, a - 4), local_mean(y, a + 4, a + 60))
        out[y, a + EXT:b + EXT] = A[y, a:b]
        out[y, b + EXT:b + 2 * EXT] = fill_band(y, b, local_mean(y, b - 60, b - 4), local_mean(y, b + 4, b + 60))
        out[y, b + 2 * EXT:] = A[y, b:]
    img = Image.fromarray(out.clip(0, 255).astype(np.uint8))
    # Îlots de caisses (abris) au milieu de chaque extension, alignés sur la grille.
    block = np.asarray(src.crop((CRATES[0], CRATES[1], CRATES[0] + 2 * TILE, CRATES[1] + 2 * TILE))).astype(float)
    xl = GRID_X0 + round((360 + 3 * TILE - GRID_X0) / TILE) * TILE - TILE
    canvas = np.asarray(img).astype(float)
    yt = GRID_Y0 + 3 * TILE
    for x, flip in ((xl, False), (wide - xl - 2 * TILE, True)):
        for y, vflip in ((yt, False), (H - yt - 2 * TILE, True)):
            b = block[:, ::-1] if flip else block
            b = b[::-1] if vflip else b
            dest = canvas[y:y + 2 * TILE, x:x + 2 * TILE]
            # Même lumière que le sol qu'il recouvre (bords du bloc comparés).
            edge = lambda m: np.concatenate([m[:6].reshape(-1, 3), m[-6:].reshape(-1, 3), m[:, :6].reshape(-1, 3), m[:, -6:].reshape(-1, 3)]).mean(0)
            canvas[y:y + 2 * TILE, x:x + 2 * TILE] = b * (edge(dest) / (edge(b) + 1e-3))
    img = Image.fromarray(canvas.clip(0, 255).astype(np.uint8))
    crop = (wide - W) // 2
    img = img.crop((crop, 0, crop + W, H))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    img.save(OUT, quality=88) if OUT.endswith('.jpg') else img.save(OUT)
    print(OUT, img.size)


if __name__ == '__main__':
    main()
