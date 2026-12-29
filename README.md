# Panel Atlas

Panneau de gestion d'abonnements pour un service IPTV. Il relie le propriétaire du serveur, les grossistes, les mini-grossistes et leurs clients.

L'interface est en français, avec une option arabe. La monnaie est le dirham (DH). L'accueil est une commande vocale ou écrite, avec la carte du réseau et le pulse des ventes. Les tableaux classiques restent dans Plus.

## Ce que fait l'application

- L'administrateur voit, pour chaque revendeur, les ventes du mois, les comptes actifs et inactifs, le palier de prix, le montant et le solde dû.
- Les prix baissent avec le volume mensuel. Paliers par défaut : 10 DH, puis 8 DH à partir de 10 000, puis 6 DH à partir de 20 000. L'administrateur peut les modifier globalement ou pour un revendeur.
- Des règles de bonus calculent l'éligibilité. L'administrateur accorde ou refuse.
- Chaque revendeur a un relevé mensuel exportable en CSV et en PDF. L'administrateur enregistre les paiements.
- Chaque client est un appareil IA Player. Le revendeur active l'appareil avec le MAC et la clé, choisit la formule, et les crédits sont débités.
- Chaque revendeur a un lien privé. Le client y lit « Installez IA Player, notez votre MAC », télécharge la version de sa plateforme, puis envoie son MAC à ce revendeur.
- Les comptes expirés passent en inactif.
- Chaque client reste lié au vendeur qui l'a créé. Un autre vendeur ne peut pas le reprendre. Le propriétaire, ou le grossiste pour ses mini-grossistes, peut transférer un client, avec une trace dans le journal.
- Le vendeur voit la santé de chaque ligne et reçoit une alerte si un client a une erreur de lecture. Le propriétaire suit les chaînes coupées ou instables.
- Le connecteur serveur est interchangeable : adaptateur d'exemple par défaut, ou panneau compatible Xtream / XUI.one.
- Le transfert de MAC est désactivé par défaut. L'administrateur l'active dans Réglages, pour tout le panneau ou par grossiste. Une ligne a droit à un transfert par an. Au-delà, le revendeur ouvre un ticket vers son grossiste, dans la limite d'un quota lié aux lignes actives. Le grossiste peut escalader vers l'administrateur.
- IA Player s'enregistre auprès du panneau avec un MAC et une clé. L'API `/api/v1/device` est figée. Le revendeur active l'appareil depuis « Activer un appareil ». Les lignes identifiant et mot de passe restent une option avancée, désactivée par défaut. Le guide d'intégration est dans `docs/IA-Player-integration.md`.

## Données d'exemple

La base de démonstration contient le propriétaire, des grossistes, des mini-grossistes et des clients. Chaque client d'exemple est un appareil IA Player, avec un MAC, une plateforme et une version. Un grossiste d'exemple dépasse 35 000 lignes sur le mois. Les identifiants de connexion ne sont pas écrits dans le dépôt.

Les comptes de démonstration sont initialisés par `scripts/seed-demo-logins.mjs`. Le script lit un mot de passe dans l'environnement, sinon il en génère un et l'affiche au lancement local. Une base déjà installée garde ses mots de passe tant que la variable correspondante n'est pas définie.

```bash
# Exemple : définir le mot de passe d'un compte, sans l'écrire dans le dépôt
export DEMO_PASSWORD_ADMIN
npm run seed:demo
```

Variables lues, toutes facultatives : `DEMO_PASSWORD_ADMIN`, `DEMO_PASSWORD_CASA`, `DEMO_PASSWORD_RABAT`, `DEMO_PASSWORD_FES`, `DEMO_PASSWORD_SOUSCASA`, `DEMO_PASSWORD_CLIENT`, `DEMO_PASSWORD_CLIENTCASA`, `DEMO_PASSWORD_NORD`, `DEMO_PASSWORD_MININORD`, `DEMO_PASSWORD_MINISUD`, `DEMO_PASSWORD_MINIEST`, `DEMO_PASSWORD_ATLAS`, `DEMO_PASSWORD_RIFADMIN`, `DEMO_PASSWORD_RIFGROS`, `DEMO_LINE_PASSWORD`, `DEMO_DEVICE_KEY`. Chaque mot de passe fourni doit contenir au moins 8 caractères.

Chaque revendeur copie son lien d'inscription privé depuis son panneau. Ce lien n'est pas déductible du nom du vendeur, et il peut être régénéré ou révoqué.

## Prérequis

- Node.js 20 ou plus
- npm

## Installation et lancement

```bash
npm install
npm run dev
```

L'application écoute sur le port 3000 par défaut (`npm run dev -- --port 3456` pour un autre port).

Sans `DATABASE_URL`, les données restent dans le dossier local `.pglite/`, qui n'est pas versionné. Avec `DATABASE_URL`, le build applique les fichiers de `migrations/`.

```bash
npm run build
npm start
```

Les tests d'isolation :

```bash
npm test
```

## Secrets et variables d'environnement

Ne jamais écrire ces valeurs dans le dépôt, ni dans le README, ni dans un fichier suivi par git. Les fournir uniquement à l'environnement d'exécution.

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | Connexion Postgres. Absente en local, la base d'exemple PGlite est utilisée. |
| `IPTV_PANEL_URL` | URL du panneau IPTV, défaut du super-admin seulement. |
| `IPTV_PANEL_API_KEY` | Clé API du panneau IPTV, défaut du super-admin seulement. |
| `LLM_API_KEY` | Clé de l'assistant. Sans elle, l'assistant répond avec les chiffres du panneau. |
| `LLM_BASE_URL` | URL de l'API du modèle. |
| `LLM_MODEL` | Nom du modèle. |
| `WHATSAPP_TOKEN` | Jeton WhatsApp. |
| `WHATSAPP_PHONE_ID` | Identifiant du numéro WhatsApp. |
| `TELEGRAM_BOT_TOKEN` | Jeton du bot Telegram. |
| `CMI_MERCHANT_ID` | Identifiant marchand CMI. |
| `CMI_STORE_KEY` | Clé de signature CMI, aussi utilisée pour le webhook de paiement. |
| `USDT_WALLET` | Adresse de réception USDT. |
| `PANEL_DEMO_PAYMENTS` | Mettre `1` seulement pour créditer tout de suite un paiement de démonstration. En production, laisser vide. |
| `DEMO_PASSWORD_*` | Mot de passe d'un compte de démonstration, lu seulement par le script de seed. Voir Données d'exemple. |
| `DEMO_LINE_PASSWORD` | Mot de passe des lignes d'exemple `demo.client` et `casa.client`, lu seulement par le script de seed. |
| `DEMO_DEVICE_KEY` | Clé appareil de la ligne d'exemple `casa.client`, lue seulement par le script de seed. |
| `SEED_DEMO_PRINT` | Mettre `1` pour afficher les mots de passe générés pendant `npm run build`. En production, laisser vide. |

Chaque propriétaire enregistre l'URL et la clé de son panneau dans Réglages. Ces valeurs sont stockées chiffrées. `IPTV_PANEL_URL` et `IPTV_PANEL_API_KEY` ne servent que de défaut au super-admin.

Sans URL ni clé, l'application reste sur l'adaptateur d'exemple. Sans les autres clés, les rappels sont seulement journalisés, et un achat de crédits reste en attente jusqu'à confirmation.

## Brancher un vrai panneau

1. Ouvrir Réglages.
2. Choisir le connecteur Xtream / XUI.one.
3. Saisir l'URL de l'API du panneau et la clé API.
4. Tester la connexion.

L'adaptateur appelle `{URL}?api_key=...&action=create_line|edit_line|disable_line|enable_line|user_info`. Pour la santé des lignes, il lit aussi `live_connections`, `user_activity` et `stream_status` quand le panneau les propose. Si le panneau utilise d'autres noms d'action, adapter `src/lib/connectors.ts`. Un contrôle tourne toutes les deux minutes, et à l'ouverture du panneau.

## Clients Windows et Android

Les deux applications ouvrent le backend web déjà hébergé. Elles n'embarquent ni la base ni les mots de passe. Le détail est dans `clients/README.md`.

URL du serveur : au premier lancement, l'application demande l'adresse HTTPS. Pour Windows, on peut aussi écrire l'URL dans `clients/backend-url.txt` avant la construction, ou passer `PANEL_BACKEND_URL`.

### Windows

Prérequis : Node.js 20+. Sur Linux, la cible NSIS demande Wine (`sudo apt-get install -y wine64`).

```bash
cd clients/windows
cp ../backend-url.txt .
npm install
npm run dist
```

L'installateur est produit dans `clients/windows/dist/PanelAtlas-Setup-1.0.0.exe`.

### Android

Prérequis : Node.js 20+, JDK 21, Android SDK (platform 35, build-tools 35).

```bash
export ANDROID_HOME="$HOME/android-sdk"
export JAVA_HOME="/usr/lib/jvm/java-21-openjdk-amd64"
cd clients/android
npm install
npx cap add android
npm run apk
```

L'APK de debug est produit dans `clients/android/android/app/build/outputs/apk/debug/app-debug.apk`.

### IA Player

Le lecteur est l'application IA Player, maintenue à part. Le panneau expose l'API appareils décrite dans `docs/IA-Player-integration.md`. La page `/simulateur` reproduit le parcours d'activation.

Pour un APK signé, générer une clé puis lancer `./gradlew assembleRelease`. Ne pas committer la clé.
