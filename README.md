<p align="center">
  <img src="icons/icon-192.png" width="88" alt="">
</p>

<h1 align="center">Coach</h1>

<p align="center">
  Chrono course / marche avec annonces vocales.<br>
  L'écran entier prend la couleur de ce que tu dois faire : <b>corail, tu cours</b> · <b>lilas, tu marches</b>.
</p>

<p align="center">
  <a href="https://github.com/nojikodaisy/coach/releases/latest/download/Coach.apk"><b>Télécharger pour Android</b></a>
  &nbsp;·&nbsp;
  <a href="https://nojikodaisy.github.io/coach/">Version web (iPhone)</a>
</p>

<br>

<p align="center">
  <img src="docs/seance.png" alt="Avant la séance, pendant un bloc de course, pendant un bloc de marche">
</p>

## La séance

Chaque séance commence par 5 min de marche et finit par 5 min de retour au calme. Entre les deux, les blocs du jour.

- **Un gros chrono** pour le bloc en cours, et ce qui vient ensuite.
- **La barre du bas** montre tous les blocs de la séance : les plus foncés sont les blocs de course.
- **La voix** annonce chaque bloc (« Cours, 2 minutes »), prévient « Encore une minute », dit « Mi-temps » sur les longs blocs, et bipe 3 fois avant chaque changement.
- **Ta musique continue** : elle baisse le temps d'une annonce, comme avec un GPS.

Le programme actuel : **premier 10 km**, 25 semaines, du lundi 30 novembre 2026 à la course du dimanche 23 mai 2027.
Une pastille corail marque les semaines faites.

## Écran verrouillé

<p align="center">
  <img src="docs/notification.png" width="460" alt="Notification Coach : Cours, ensuite marche 1:00, avec Pause et Suivant">
</p>

Sur Android, la séance tourne dans un service : téléphone dans la poche, écran éteint, la voix et les bips continuent.
La notification suit le bloc en cours avec un compte à rebours, la progression de la séance, et les boutons **Pause** et **Suivant**.

Sur Android 16, c'est une **Live Update** : le compte à rebours s'affiche aussi en haut de l'écran, et la barre est découpée en blocs corail et lilas.

<p align="center">
  <img src="docs/verrouille-et-sombre.png" width="620" alt="La notification sur l'écran verrouillé, et l'appli en thème sombre">
</p>

## Installer

**Android** : ouvrir [Coach.apk](https://github.com/nojikodaisy/coach/releases/latest/download/Coach.apk) sur le téléphone, puis l'ouvrir depuis l'appli **Fichiers** → **Téléchargements**.
Au premier lancement, accepter les notifications. Si le bouton **« Activer le direct »** apparaît, il mène au réglage des Live Updates.
Quand une nouvelle version sort, Coach affiche un bouton **« Mise à jour »**.

**iPhone** : ouvrir la [version web](https://nojikodaisy.github.io/coach/) dans Safari → **Partager** → **Sur l'écran d'accueil**.
Elle marche hors ligne, mais garde l'écran allumé pendant la séance : iOS met les applis web en pause quand l'écran s'éteint.

## Comment c'est fait

```
index.html, sw.js, manifest.json   la version web (PWA), publiée sur GitHub Pages
mobile/                             l'appli Android (Expo)
  App.tsx                           l'écran
  src/programs.ts                   les programmes et leurs séances
  modules/coach-session/            le service natif en Kotlin : chrono, voix, bips, notification
.github/workflows/android.yml       construit l'APK et le publie dans les Releases
```

- **Version web** : une seule page HTML, sans dépendance. Le service worker charge toujours la dernière version quand il y a du réseau, et garde une copie pour le hors ligne.
- **Appli Android** : Expo SDK 58. L'écran lit l'état du service natif plusieurs fois par seconde. Le service garde le processeur éveillé pendant la séance (pas l'écran), parle avec la synthèse vocale d'Android et laisse le système faire défiler le compte à rebours de la notification.
- **Publier** : pousser sur `main` un changement dans `mobile/`. GitHub Actions construit l'APK et crée une Release. Détails dans [mobile/README.md](mobile/README.md).

### Ajouter un programme

Les programmes sont une simple liste, dans `mobile/src/programs.ts` (et `PROGRAMS` dans `index.html` pour la version web) :

```ts
{
  id: '10k',
  name: 'Premier 10 km',
  start: new Date(2026, 10, 30),                        // lundi de la semaine 1
  goal: { date: new Date(2027, 4, 23), label: '23 mai' },
  weeks: [
    [S('2 min / 1 min × 8', R(2, 1, 8))],               // R(course, marche, répétitions)
    [short(30), long(7, 53)],                           // deux séances au choix
    …
  ],
}
```

<br>

<p align="center"><sub>Police <a href="https://github.com/Omnibus-Type/Archivo">Archivo</a> (SIL Open Font License).</sub></p>
