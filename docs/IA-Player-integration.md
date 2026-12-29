# Intégration IA Player avec le panneau

Ce document suffit pour brancher IA Player sur le panneau. Il ne suppose aucun accès au code du panneau.

IA Player est l'application de lecture du propriétaire. Elle existe pour Android téléphone, Android TV et box TV, Samsung Tizen et LG webOS. Les versions publiées sont sur https://github.com/mribty2013-ship-it/vex-player-releases. Le code de IA Player est maintenu par une autre équipe. Le panneau fournit seulement l'API appareils, l'activation par le revendeur, et ce guide.

## Rôle de chaque côté

IA Player :

1. Au premier lancement, génère un MAC stable au format `XX:XX:XX:XX:XX:XX` et une clé appareil, puis les conserve sur l'appareil.
2. Affiche ce MAC et cette clé, avec un QR code si l'écran le permet.
3. S'enregistre auprès du panneau. L'appareil passe en `pending`, c'est-à-dire en attente d'activation.
4. Interroge le statut. Tant que le revendeur n'a pas activé l'appareil, aucun identifiant de ligne n'est renvoyé.
5. Une fois l'appareil actif, récupère l'accès (playlist ou identifiants Xtream) et démarre la lecture.
6. Envoie un heartbeat, signale un problème, et affiche le contact du revendeur si l'abonnement est expiré ou suspendu.

Le panneau :

1. Chaque client est un appareil IA Player. Le revendeur ouvre « Activer un appareil », saisit ou scanne le MAC et la clé, choisit la formule, puis active.
2. Les crédits sont déduits selon les règles habituelles.
3. L'appareil est lié à ce MAC et appartient à ce revendeur. La fiche client montre le MAC, la plateforme, la version et la dernière vue.
4. Le renouvellement, la suspension, l'essai, la santé et les tickets portent sur cet appareil. Un essai demande aussi le MAC et la clé.
5. Le lien revendeur et la mini-boutique demandent au client d'installer IA Player, de noter son MAC, puis d'envoyer ce MAC. Les téléchargements Android viennent de la dernière version téléphone ou TV. Samsung Tizen et LG webOS viennent de la dernière release dont le tag commence par `smart-tv-`, fichiers `.wgt` et `.ipk`.
6. Les lignes identifiant et mot de passe restent une option avancée, désactivée par défaut, que l'administrateur peut activer par serveur.
7. L'expiration, la suspension et le transfert de MAC s'appliquent ensuite. Le transfert de MAC reste derrière l'interrupteur administrateur, désactivé par défaut. Un ancien MAC transféré ne reçoit plus d'accès.

L'API appareils `/api/v1/device/*` décrite plus bas est la version 1. Elle est figée : routes, champs, états et signature HMAC.

## Ce que l'administrateur donne à l'équipe IA Player

Dans le panneau, Réglages, carte « IA Player » :

- le code serveur, par exemple `ATLAS`
- la clé application, une chaîne secrète propre à ce serveur

La clé application ne doit pas être écrite dans un dépôt public. Une application publiée peut l'embarquer, mais elle doit rester hors des journaux. L'administrateur peut la renouveler. Après renouvellement, les anciennes signatures sont refusées.

L'URL de base est celle du panneau, par exemple `https://panel.example`.

## Signature des requêtes

Toutes les routes `/api/v1/device/*` sauf le média d'exemple exigent une signature.

En-têtes obligatoires :

| En-tête | Valeur |
| --- | --- |
| `Content-Type` | `application/json` |
| `X-Atlas-Tenant` | code serveur, en majuscules |
| `X-Atlas-Timestamp` | heure Unix en secondes, texte |
| `X-Atlas-Signature` | HMAC-SHA256 hexadécimal, en minuscules |

Après l'enregistrement, les autres routes exigent aussi :

| En-tête | Valeur |
| --- | --- |
| `Authorization` | `Bearer <jeton appareil>` |

Chaîne à signer, sans espace ajouté :

```text
<timestamp>.<METHOD>.<chemin>.<corps brut>
```

Exemple :

```text
1767040000.POST./api/v1/device/register.{"mac":"02:1A:79:C5:A0:11","deviceKey":"000000","appVersion":"1.4.0","platform":"android","tenantCode":"ATLAS"}
```

La signature est :

```text
hex(HMAC_SHA256(clé_application, chaîne_à_signer))
```

Le chemin est uniquement le chemin, sans domaine ni query. La méthode est en majuscules. Le corps est exactement celui envoyé, octet pour octet. Un horodatage écarté de plus de 300 secondes est refusé. Le panneau limite aussi le débit : au-delà d'environ 40 requêtes par minute et par adresse, la réponse est `429`.

## États

| `state` | Sens | Accès ligne |
| --- | --- | --- |
| `pending` | Enregistré, pas encore activé | non |
| `active` | Lié à une ligne active | oui, via `/access` seulement |
| `expired` | Abonnement expiré | non |
| `suspended` | Ligne suspendue | non |
| `transferred` | Ce MAC n'est plus celui de la ligne | non |

`/status` et `/contact` ne renvoient jamais le mot de passe de ligne, ni l'URL de playlist. `/access` renvoie l'accès seulement si l'état est `active`. Sinon la réponse est `403`.

## Routes

### POST `/api/v1/device/register`

Enregistre l'appareil ou renouvelle son jeton. La clé appareil doit correspondre si le MAC est déjà connu.

Requête :

```json
{
  "mac": "02:1A:79:C5:A0:11",
  "deviceKey": "000000",
  "appVersion": "1.4.0",
  "platform": "android",
  "tenantCode": "ATLAS"
}
```

`platform` vaut par exemple `android`, `android-tv`, `tizen` ou `webos`.
`mac` doit être au format `XX:XX:XX:XX:XX:XX`. `deviceKey` fait entre 4 et 64 caractères. Sur Tizen et webOS, si l'appareil n'expose pas son adresse matérielle, générer un MAC stable une seule fois et le conserver.

Réponse `200` :

```json
{
  "token": "4f0c...jeton...",
  "state": "pending"
}
```

Conserver le jeton. Un nouvel enregistrement avec la même clé appareil remplace le jeton précédent. Si ce MAC a été transféré, `state` vaut `transferred`.

Erreurs : `400` appareil invalide ou clé incorrecte, `401` signature refusée, `429` trop de requêtes.

### POST `/api/v1/device/status`

Corps : `{}`.

Réponse `200` :

```json
{
  "state": "pending",
  "mac": "02:1A:79:C5:A0:11",
  "expiresAt": null,
  "message": "En attente d'activation.",
  "contact": { "name": null, "phone": null, "whatsapp": null }
}
```

Quand la ligne existe, `contact` contient le revendeur :

```json
{
  "state": "expired",
  "mac": "02:1A:79:C5:A0:11",
  "expiresAt": "2026-12-01T10:00:00.000Z",
  "message": "Abonnement expiré. Contactez votre revendeur.",
  "contact": {
    "name": "Grossiste Casa",
    "phone": "0661000001",
    "whatsapp": "https://wa.me/212661000001"
  }
}
```

### POST `/api/v1/device/access`

À appeler seulement après un statut `active`. Corps : `{}`.

Réponse `200` en mode Xtream :

```json
{
  "mode": "xtream",
  "expiresAt": "2027-01-20T10:00:00.000Z",
  "playlistUrl": "https://iptv.example/get.php?username=ligne&password=secret&type=m3u_plus",
  "xtream": {
    "baseUrl": "https://iptv.example",
    "username": "ligne",
    "password": "secret"
  }
}
```

Réponse `200` quand le panneau est en adaptateur d'exemple :

```json
{
  "mode": "mock",
  "expiresAt": "2027-01-20T10:00:00.000Z",
  "playlistUrl": "https://panel.example/api/v1/device/playlist",
  "xtream": null
}
```

Les flux de l'adaptateur d'exemple pointent vers le panneau lui-même.

Réponse `401` si le jeton est absent ou révoqué, par exemple après un transfert de MAC. Réponse `403` si le jeton est valide mais que l'appareil n'est pas actif :

```json
{ "error": "Accès indisponible tant que l'appareil n'est pas actif." }
```

En mode exemple, la playlist se télécharge avec `POST /api/v1/device/playlist`. La réponse est un fichier M3U, pas du JSON. La seule route sans signature est `GET /api/v1/device/media/sample`, un média de démonstration.

### POST `/api/v1/device/heartbeat`

Corps :

```json
{ "appVersion": "1.4.0" }
```

Réponse `200` :

```json
{ "ok": true, "lastSeenAt": "2026-12-29T21:10:00.000Z" }
```

À envoyer au démarrage puis périodiquement, par exemple toutes les cinq minutes.

### POST `/api/v1/device/contact`

Corps : `{}`. Sert l'écran expiré ou suspendu.

```json
{
  "state": "expired",
  "message": "Abonnement expiré. Contactez votre revendeur.",
  "contact": {
    "name": "Grossiste Casa",
    "phone": "0661000001",
    "whatsapp": "https://wa.me/212661000001"
  }
}
```

### POST `/api/v1/device/report`

Réservé à un appareil actif. Le signalement arrive chez le revendeur, dans le suivi de santé des lignes.

```json
{
  "channel": "2M",
  "message": "Le flux s'arrête après quelques secondes"
}
```

Réponse `200` : `{ "ok": true }`.

## Boucle conseillée

1. Lire ou créer le MAC et la clé appareil.
2. `register`, conserver le jeton.
3. Toutes les quelques secondes tant que l'état est `pending`, appeler `status`.
4. Si `active`, appeler `access` une fois, puis lire.
5. Si `expired`, `suspended` ou `transferred`, arrêter la lecture et afficher `contact`.
6. `heartbeat` régulier.
7. Le bouton de signalement appelle `report`.

Ne pas demander au client de saisir une URL de serveur, un identifiant Xtream ou un mot de passe. Ces valeurs arrivent par `/access`.

## Exemple Android (Kotlin)

Cet exemple n'utilise que le SDK Android. `BASE_URL`, `TENANT_CODE` et `APP_KEY` viennent de la configuration de IA Player.

```kotlin
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

object PanelDeviceApi {
    const val BASE_URL = "https://panel.example"
    const val TENANT_CODE = "ATLAS"
    const val APP_KEY = "aip_remplacer_par_la_cle_admin"

    fun post(path: String, body: JSONObject, token: String? = null): JSONObject {
        val raw = body.toString()
        return postRaw(path, raw, token)
    }

    fun postRaw(path: String, raw: String, token: String? = null): JSONObject {
        val timestamp = (System.currentTimeMillis() / 1000L).toString()
        val signature = sign(timestamp, "POST", path, raw)
        val connection = (URL(BASE_URL + path).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("X-Atlas-Tenant", TENANT_CODE)
            setRequestProperty("X-Atlas-Timestamp", timestamp)
            setRequestProperty("X-Atlas-Signature", signature)
            if (token != null) setRequestProperty("Authorization", "Bearer $token")
        }
        connection.outputStream.use { it.write(raw.toByteArray(Charsets.UTF_8)) }
        val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
        val text = stream.bufferedReader().readText()
        if (connection.responseCode !in 200..299) {
            Log.w("IAPlayer", "HTTP ${connection.responseCode}")
            throw IllegalStateException(text)
        }
        return JSONObject(text)
    }

    private fun sign(timestamp: String, method: String, path: String, body: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(APP_KEY.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val bytes = mac.doFinal("$timestamp.$method.$path.$body".toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }
}

fun registerDevice(mac: String, deviceKey: String, platform: String): String {
    val raw = JSONObject()
        .put("mac", mac)
        .put("deviceKey", deviceKey)
        .put("appVersion", "1.4.0")
        .put("platform", platform)
        .put("tenantCode", PanelDeviceApi.TENANT_CODE)
        .toString()
    val response = PanelDeviceApi.postRaw("/api/v1/device/register", raw)
    return response.getString("token")
}
```

Sur Android TV, le même appel HTTP s'applique. Seul l'écran change : MAC et clé en grand, focus télécommande.

## Exemple Tizen et webOS (JavaScript)

Tizen et webOS peuvent utiliser `fetch` et Web Crypto. Le corps doit être exactement la chaîne signée.

```javascript
const BASE_URL = "https://panel.example";
const TENANT_CODE = "ATLAS";
const APP_KEY = "aip_remplacer_par_la_cle_admin";

async function hmacHex(secret, message) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function panelPost(path, payload, token) {
  const body = JSON.stringify(payload || {});
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = await hmacHex(APP_KEY, timestamp + ".POST." + path + "." + body);
  const headers = {
    "Content-Type": "application/json",
    "X-Atlas-Tenant": TENANT_CODE,
    "X-Atlas-Timestamp": timestamp,
    "X-Atlas-Signature": signature,
  };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(BASE_URL + path, { method: "POST", headers, body });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "requête refusée");
  return data;
}

async function boot(mac, deviceKey, platform) {
  const registered = await panelPost("/api/v1/device/register", {
    mac,
    deviceKey,
    appVersion: "1.4.0",
    platform,
    tenantCode: TENANT_CODE,
  });
  const status = await panelPost("/api/v1/device/status", {}, registered.token);
  if (status.state !== "active") return { token: registered.token, status, access: null };
  const access = await panelPost("/api/v1/device/access", {}, registered.token);
  return { token: registered.token, status, access };
}
```

`platform` vaut `tizen` ou `webos`.

## Exemple HTTP générique

```bash
BODY='{"mac":"02:1A:79:C5:A0:11","deviceKey":"000000","appVersion":"1.4.0","platform":"android","tenantCode":"ATLAS"}'
TS=$(date +%s)
SIG=$(printf '%s' "$TS.POST./api/v1/device/register.$BODY" | openssl dgst -sha256 -hmac "$APP_KEY" | awk '{print $2}')
curl -sS -X POST "$BASE_URL/api/v1/device/register" \
  -H "Content-Type: application/json" \
  -H "X-Atlas-Tenant: ATLAS" \
  -H "X-Atlas-Timestamp: $TS" \
  -H "X-Atlas-Signature: $SIG" \
  --data "$BODY"
```

Puis, avec le jeton reçu :

```bash
BODY='{}'
TS=$(date +%s)
SIG=$(printf '%s' "$TS.POST./api/v1/device/status.$BODY" | openssl dgst -sha256 -hmac "$APP_KEY" | awk '{print $2}')
curl -sS -X POST "$BASE_URL/api/v1/device/status" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Atlas-Tenant: ATLAS" \
  -H "X-Atlas-Timestamp: $TS" \
  -H "X-Atlas-Signature: $SIG" \
  --data "$BODY"
```

## Activation côté revendeur

Le revendeur n'utilise pas cette API. Dans le panneau :

1. Ouvrir « Activer un appareil ».
2. Saisir ou scanner le MAC et la clé affichés par IA Player.
3. Vérifier que l'appareil est en attente.
4. Saisir le nom et le téléphone du client, choisir la formule, activer.

Le client peut aussi envoyer son MAC depuis le lien du revendeur. Ce MAC reste rattaché à ce revendeur. Un autre revendeur ne peut pas l'activer.

Le téléphone sert les règles de propriété du client. Un client déjà lié à un autre revendeur est refusé.

## Erreurs fréquentes

- `401 Signature invalide` : corps différent de celui signé, clé renouvelée, ou chemin incorrect.
- `401 Horodatage expiré` : horloge de l'appareil fausse de plus de cinq minutes.
- `401 Jeton appareil invalide` : jeton absent, ancien, ou révoqué après un transfert de MAC. Réenregistrer avec le même MAC et la même clé, puis relire `/status`.
- `403` sur `/access` : l'appareil n'est pas actif. Relire `/status` et ne pas afficher d'identifiants.
- `transferred` : ce MAC n'est plus celui de la ligne. Arrêter la lecture et afficher le contact du revendeur.
- `429` : ralentir les appels de statut.

## Démonstration

Sur un panneau de démonstration, la page `/simulateur` joue le rôle de IA Player : elle affiche un MAC et une clé, s'enregistre, puis se débloque après l'activation par le revendeur.
