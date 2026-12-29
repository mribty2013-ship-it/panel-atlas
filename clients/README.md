# Clients Windows et Android

Les deux applications sont des coques. Elles ouvrent le backend web déjà hébergé. Elles n'embarquent ni la base ni les mots de passe.

## URL du serveur

1. Publier l'application web.
2. Au premier lancement, l'application Windows et l'application Android demandent l'adresse HTTPS du serveur, puis l'enregistrent.
3. Pour Windows, on peut aussi écrire l'URL dans `clients/backend-url.txt` avant la construction, ou passer `PANEL_BACKEND_URL`.

Exemple :

```bash
echo "https://votre-app.example" > clients/backend-url.txt
```

## Windows

Prérequis : Node.js 20+.

```bash
cd clients/windows
cp ../backend-url.txt .
npm install
npm run dist
```

L'installateur est produit dans `clients/windows/dist/PanelAtlas-Setup-1.0.0.exe`.

Sur Linux, la cible NSIS demande Wine :

```bash
sudo apt-get install -y wine64
```

## Android

Prérequis : Node.js 20+, JDK 21, Android SDK (platform 35, build-tools 35).

```bash
export ANDROID_HOME="$HOME/android-sdk"
export JAVA_HOME="/usr/lib/jvm/java-21-openjdk-amd64"
cd clients/android
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npm run apk
```

L'APK de debug est produit dans :

`clients/android/android/app/build/outputs/apk/debug/app-debug.apk`

Pour un APK signé de production, générer une clé puis lancer `./gradlew assembleRelease` avec la config de signature Android habituelle. Ne pas committer la clé.
