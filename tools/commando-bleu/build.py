"""Construit public/assets/commando/commando_bleu.png à partir de la planche dessinée
« Planche de sprites du Commando bleu.png » (même dossier), au format attendu par
commando_animations.json : cases de 96 px, 32 colonnes × 56 lignes, fond transparent.

La planche dessinée n'a pas de grille régulière et ne couvre pas toutes les directions :
chaque personnage est repéré automatiquement, puis rangé à la main (tableaux ci-dessous)
par direction et par action. Les directions manquantes sont obtenues par symétrie
(gauche ↔ droite). Les couches legs_* / torso_* sont le bas / le haut du corps.

Usage : python tools/commando-bleu/build.py
"""
import json
import os
from statistics import median

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DIR = os.path.join(ROOT, 'public', 'assets', 'commando')
SRC = os.path.join(DIR, 'Planche de sprites du Commando bleu.png')
OUT = os.path.join(DIR, 'commando_bleu.png')
META = json.load(open(os.path.join(DIR, 'commando_animations.json'), encoding='utf-8'))
CELL = 96

# ───────────── 1. Repérage des personnages ─────────────
src = Image.open(SRC).convert('RGBA')
alpha = np.asarray(src)[..., 3]
lab, _ = ndimage.label(ndimage.binary_dilation(alpha > 40, iterations=1))
boxes = [(s[0].start, s[0].stop, s[1].start, s[1].stop)
         for i, s in enumerate(ndimage.find_objects(lab)) if (lab[s] == i + 1).sum() > 120]
# Même ordre que les numéros relevés sur la planche (par rangée, puis de gauche à droite).
boxes.sort(key=lambda b: (round(((b[0] + b[1]) / 2) / 30), b[2]))


def tight(img):
    a = np.asarray(img)[..., 3]
    ys, xs = np.nonzero(a > 20)
    return img.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)) if len(xs) else img


def pieces(i):
    """Un repère peut contenir plusieurs personnages collés : on le coupe en parts égales."""
    y0, y1, x0, x1 = boxes[i]
    w, h = x1 - x0, y1 - y0
    nx = max(1, round(w / 56))
    ny = 2 if h > 110 else 1
    out = []
    for j in range(ny):
        for k in range(nx):
            out.append(tight(src.crop((x0 + k * w // nx, y0 + j * h // ny, x0 + (k + 1) * w // nx, y0 + (j + 1) * h // ny))))
    return out


def sprite(ref):
    """'12' → personnage 12 ; '31.1' → 2e part du repère 31 ; préfixe '~' → retourné (miroir)."""
    flip = ref.startswith('~')
    ref = ref.lstrip('~')
    i, _, k = ref.partition('.')
    img = pieces(int(i))[int(k or 0)]
    return img.transpose(Image.FLIP_LEFT_RIGHT) if flip else img


# ───────────── 2. Classement (numéros relevés sur la planche) ─────────────
def R(*refs):
    return [str(r) for r in refs]


def mirror(pool):
    return [r[1:] if r.startswith('~') else '~' + r for r in pool]


IDLE = {
    'down': R(0, 1, 2, 4, 5, 6, 7, 8),
    'down_right': R('31.0', '31.1', 32, '33.0', '33.1', 34, 35, 36),
    'right': R('87.0', '87.1', 88, 90, 91, 92, '37.0', 79),
    'up_left': R(16, 17, 18, 62, 63, 64, 65, 66),
    'up': R(160, 161, 162, 163, 164, 165, 166, 167),
}
MOVE = {
    'down': R(272, 273, 274, 275, 276, 277, 278, 266),
    'down_right': R(74, 86, 36, 35, 34, '33.1', '33.0', 32),
    'right': R('89.0', '89.1', '89.2', 90, 91, 92, '87.0', '87.1'),
    'up_left': R(101, 102, 103, 104, 105, 106, 107, 108),
    'up': R(25, 26, 27, 28, 29, 30, 39, 40),
}
AIM = {
    'down': R(68, 44, 60, 263, 264, 265),
    'down_left': R(120, 121, 122, 123, 124, 125),
    'left': R(135, 136, 137, 138, 139, 140),
    'up_left': R(172, 173, 174, 175, 176, 177),
    'up': R(178, 179, 180, 178, 179, 180),
    'up_right': R(198, 199, 200, 201, 202, 198),
}
SHOOT = {
    'down': R(263, 264, 265, 68, 44, 60),
    'down_left': R(126, 127, 128, 129, 126, 127),
    'left': R(141, 142, 143, 144, 156, 157),
    'up_left': R(185, 195, 196, 197, 186, 187),
    'up': R(178, 179, 180, 179, 178, 180),
    'up_right': R(198, 199, 200, 201, 202, 199),
}


def complete(pools):
    """Complète les 8 directions par symétrie gauche ↔ droite."""
    pairs = [('left', 'right'), ('down_left', 'down_right'), ('up_left', 'up_right')]
    out = dict(pools)
    for a, b in pairs:
        if a not in out and b in out:
            out[a] = mirror(out[b])
        if b not in out and a in out:
            out[b] = mirror(out[a])
    return out


IDLE, MOVE, AIM, SHOOT = (complete(p) for p in (IDLE, MOVE, AIM, SHOOT))

SPECIAL = {
    'hit_down': R(224, 225, 226, 227),
    'knockback_down': R(279, 224, 225, 226, 227, 228, 229, 224),
    'death': R(224, 225, 226, 230, 231, 232, 220, 221, 222, 223, 233, 269),
    'victory_down': R('291.0', '291.1', 237, 238, 239, 240, 241, 242, 243, 244, 245, 246),
    'defeat_down': R(280, 281, 282, 283, 284, 285, 286, 287, 248, 249),
    'respawn_down': R(288, 289, 290, 292, 293, 294, 295, 296, 297, 298, 300, 0),
    'spawn_effect_down': R(301, 302, 303, 301, 302, 303, 288, 289, 290, 292, 293, 0),
    'invulnerability_down': R(215, 211, 212, 252, 253, 254, 255, 256),
    'super_charge_down': R(288, 289, 290, 252, 253, 254, 255, 256, 288, 289),
}
LYING = {221, 222, 223, 233, 234, 235, 236, 268, 269, 270, 271}


def frames_for(key, anim, direction, n):
    """Liste de n références pour une animation."""
    if key in SPECIAL:
        pool = SPECIAL[key]
    elif anim == 'death':
        pool = SPECIAL['death']
    elif anim == 'turn':
        order = ['down', 'down_right', 'right', 'up_right', 'up', 'up_left', 'left', 'down_left']
        pool = [IDLE[d][0] for d in order] * 2
    else:
        d = direction or 'down'
        base = anim.replace('legs_', '').replace('torso_', '')
        if base in ('idle', 'reload', 'reload_complete', 'out_of_ammo', 'damage_recovery', 'super_recovery', 'invulnerability', 'hit', 'knockback'):
            pool = IDLE[d]
        elif base in ('walk', 'run'):
            pool = MOVE[d]
        elif base in ('aim', 'super_charge'):
            pool = AIM[d]
        elif base in ('shoot', 'weapon_recoil', 'super_attack'):
            pool = SHOOT[d]
        else:
            pool = IDLE[d]
    return [pool[i % len(pool)] for i in range(n)]


# ───────────── 3. Mise à l'échelle et placement dans la case ─────────────
standing_h = median(sprite(r).height for r in IDLE['down'])
SCALE = 56 / standing_h          # même hauteur que les autres planches (56 px de corps)


def band(i):
    y0, y1 = boxes[i][0], boxes[i][1]
    return round(((y0 + y1) / 2) / 30)


def _band_factors():
    """Les rangées de la planche ne sont pas dessinées à la même taille : on les ramène
    à la hauteur des personnages de la première rangée (médiane des personnages debout)."""
    heights = {}
    for i, (y0, y1, _x0, _x1) in enumerate(boxes):
        if i in LYING or y1 - y0 > 110:
            continue
        heights.setdefault(band(i), []).append(y1 - y0)
    return {k: min(1.2, max(0.8, standing_h / median(v))) for k, v in heights.items()}


BAND_FACTOR = _band_factors()
FEET_Y = 73                      # bas des pieds dans la case (comme les autres couleurs)
WAIST_Y = 58                     # séparation buste / jambes pour les couches combinées


def head_center_x(img):
    a = np.asarray(img)[..., 3]
    top = a[: max(1, int(a.shape[0] * 0.55))]
    xs = np.nonzero(top > 40)[1]
    return xs.mean() if len(xs) else img.width / 2


_cache = {}


def cell_image(ref, layer):
    key = (ref, layer)
    if key in _cache:
        return _cache[key]
    img = sprite(ref)
    k = SCALE * BAND_FACTOR.get(band(int(ref.lstrip('~').split('.')[0])), 1)
    w, h = max(1, round(img.width * k)), max(1, round(img.height * k))
    img = img.resize((w, h), Image.LANCZOS)
    cell = Image.new('RGBA', (CELL, CELL))
    if int(ref.lstrip('~').split('.')[0]) in LYING:
        x, y = CELL // 2 - w // 2, 60 - h // 2
    else:
        x, y = round(CELL / 2 - head_center_x(img)), FEET_Y - h
    cell.alpha_composite(img, (max(0, min(CELL - w, x)), max(0, min(CELL - h, y))))
    if layer == 'lower':
        cell.paste((0, 0, 0, 0), (0, 0, CELL, WAIST_Y - 4))
    elif layer == 'upper':
        cell.paste((0, 0, 0, 0), (0, WAIST_Y, CELL, CELL))
    _cache[key] = cell
    return cell


def main():
    sheet = Image.new('RGBA', (META['width'], META['height']))
    for key, a in META['animations'].items():
        refs = frames_for(key, a['anim'], a.get('direction'), a['frames'])
        for ref, (x, y, _w, _h) in zip(refs, a['rects']):
            sheet.alpha_composite(cell_image(ref, a.get('layer', 'full')), (x, y))
    sheet.save(OUT, optimize=True)
    print(f'{OUT} : {sheet.size[0]} × {sheet.size[1]}, échelle {SCALE:.2f}, {len(boxes)} personnages repérés')


if __name__ == '__main__':
    main()
