# Coach

Chrono course / marche (fractionné) avec annonces vocales. Une seule page HTML, installable comme une appli (PWA), qui marche hors ligne.

- Programme actuel : premier 10 km (25 semaines, course le 23 mai 2027).
- Écran corail = cours, lilas = marche. Voix en français, bips, notification avec Pause / Suivant.

**Appli Android** (continue écran verrouillé, notification en direct) : dossier [`mobile/`](mobile/README.md),
APK : <https://github.com/nojikodaisy/coach/releases/latest/download/Coach.apk>

## Fichiers

- `index.html` : l'appli (les programmes sont en haut du script, dans `PROGRAMS`)
- `sw.js` : service worker (hors ligne + mises à jour)
- `manifest.json`, `icons/` : installation sur l'écran d'accueil

## Mises à jour

Pousser sur `main` suffit : l'appli charge toujours la dernière version quand il y a du réseau, et garde une copie pour le hors ligne. Changer `VERSION` dans `sw.js` seulement si on supprime ou renomme des fichiers.
