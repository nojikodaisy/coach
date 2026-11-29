# Coach — appli Android

La même séance que la version web, mais elle continue **écran verrouillé** :

- un service Android tient le chrono, la voix et les bips, même téléphone dans la poche ;
- la notification est une **Live Update** d'Android 16 : compte à rebours du bloc dans la barre d'état
  et sur l'écran verrouillé, barre de la séance en corail (courir) et lilas (marcher), boutons Pause / Suivant ;
- la musique continue : elle baisse juste le temps d'une annonce, comme avec un GPS.

Expo SDK 58. Le service natif est dans `modules/coach-session` (Kotlin), l'écran dans `App.tsx`,
le plan dans `src/programs.ts`.

## Installer

Sur le téléphone : <https://github.com/nojikodaisy/coach/releases/latest/download/Coach.apk>,
puis ouvrir le fichier (autoriser Chrome à installer des applis si Android le demande).
Quand une nouvelle version est publiée, l'appli affiche un bouton « Mise à jour ».

## Publier une version

Pousser sur `main` un changement dans `mobile/` : GitHub Actions construit l'APK et crée une Release
(`.github/workflows/android.yml`).

Signature : si les secrets `ANDROID_KEYSTORE_B64` et `ANDROID_KEYSTORE_PASSWORD` existent, l'APK est signé
avec cette clé (alias `coach`), sinon avec la clé par défaut d'Expo. Changer de clé oblige à désinstaller
une fois l'appli.

## Construire sur l'ordinateur

```
npm install
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
```

## iPhone

Pas encore : il faut un Mac (ou EAS Build) et un compte Apple Developer (99 €/an) pour les Live Activities.
