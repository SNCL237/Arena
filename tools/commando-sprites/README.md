# Générateur des spritesheets du Commando

Le Commando est dessiné par code (modèle 3/4 vue de dessus, `model.ts`), animé (`anims.ts`), puis exporté en planches (`sheet.ts`).

1. `npx tsc -p tools/commando-sprites` (compile dans `tools/commando-sprites/build/`).
2. Ouvrir une page qui importe `build/sheet.js` et appelle `generateAll()` : on obtient les PNG (une planche par couleur + effets) et les métadonnées en data URL.
3. Copier les fichiers dans `public/assets/commando/`.

Réglages utiles : couleurs dans `PALETTES` (model.ts), proportions (`HEAD_R`, `AFRO_R`…), caméra (`ELEV`, `SCALE`), images et vitesses de chaque animation dans `ANIMS` (anims.ts).
