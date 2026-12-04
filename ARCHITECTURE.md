# GameLife : comment c'est construit, et pourquoi

Ce document explique chaque choix du code, pour que tu puisses le relire, le modifier et le défendre.
Lis-le avec les fichiers ouverts à côté : les commentaires du code reprennent les mêmes idées, au bon endroit.

---

## 1. Vue d'ensemble

GameLife est une **PWA** (application web installable) : du HTML, du CSS et du JavaScript « à la main »,
sans framework ni étape de build. GitHub Pages l'héberge, et toutes tes données restent **sur ton téléphone**.

Chaque page suit la même boucle, celle que tu as construite en octobre :

```
clic / saisie → le handler modifie state → save(state) → render()
```

`render()` reconstruit l'affichage **à partir de `state`** et seulement de lui. On ne « bricole » jamais le DOM à côté :
si l'écran est faux, c'est que `state` est faux, ou que `render()` l'affiche mal. Deux endroits à vérifier, pas plus.

| Page | Script | Rôle |
|---|---|---|
| `index.html` | `js/home.js` | Ton perso, son arme équipée, les habitudes du jour, les réglages (nom, photo, sauvegarde) |
| `html/projects.html` | `js/projects.js` | Projets, étapes, habitudes, preuves photo/vidéo |
| `html/inventory.html` | `js/inventory.js` | Tirages (gacha), collection, équiper une arme |
| `html/friends.html` | `js/friends.js` | Partager sa carte, ajouter / voir ses amis |

Modules partagés :

| Fichier | Rôle | Testé par `npm test` ? |
|---|---|---|
| `js/rules.js` | **Règles du jeu** : XP, niveaux, dates, habitudes, monnaie, tirages. Que des fonctions pures | Oui |
| `js/card.js` | Format de la carte d'ami (encoder, décoder, nettoyer) | Oui |
| `js/storage.js` | localStorage + `normalizeState` (migration des vieilles sauvegardes) | Oui (`normalizeState`) |
| `js/weapons.js` | Catalogue des armes (données fixes) | Oui (tests de données) |
| `js/render.js` | Affichages communs : en-tête du joueur, `el()`, `assetUrl()`, ligne d'habitude | Non (DOM) |
| `js/ui.js` | Interactions communes : toast, annonce d'XP, choix d'une preuve, cocher une habitude | Non (DOM) |
| `js/proofs.js` | IndexedDB : photos/vidéos de preuve + photo de profil | Non (navigateur) |
| `js/pwa.js` | Service worker, mises à jour automatiques, stockage persistant, rafraîchissement au retour dans l'app | Non |
| `sw.js` | Service worker : hors ligne, une version = un cache | Oui (liste des fichiers, ligne `VERSION`) |
| `.github/workflows/deploy.yml` | Mise en ligne : tests, numéro de version, publication | Oui (la commande `sed`) |

**Pourquoi cette séparation ?** Tout ce qui est *calcul* va dans `rules.js` / `card.js` / `normalizeState`.
Ce sont des fonctions pures, donc testables en une milliseconde avec `node --test`, sans navigateur.
Tout ce qui touche au DOM, au stockage ou au hasard reste dans les pages, et passe ses résultats aux fonctions pures.
Exemple : `inventory.js` appelle `Math.random()`, puis donne le nombre à `rollRarity(roll)`. C'est pour ça que tes tests
de `rollRarity` peuvent dire « 0.6 donne 3★ » sans dépendre de la chance.

---

## 2. La forme de `state`

```js
{
  playerId: "mq3x9k2a7f",          // identifie le joueur (cartes d'amis)
  name: "Arthurooo",
  nickname: "loser",
  projects: [
    {
      id: "mq3xa1b2c3",            // stable : les preuves photo s'y rattachent
      title: "100 kg on the 3 lifts",
      icon: "🏋️",                   // "" = 🎯 à l'affichage
      steps: [
        { text: "Bench 70 kg", done: true, doneOn: "2026-12-03" },  // doneOn : le jour où tu l'as cochée
        { text: "Bench 80 kg", done: false }                        // pas cochée → pas de doneOn
      ],
      due: "2026-12-31",            // "" = pas de deadline (un jeu, un livre… à ton rythme)
      habits: [
        { id: "mq3xb4d5e6", title: "Gym", perWeek: 5, dates: ["2026-12-01", "2026-12-02"] }
      ]
    }
  ],
  inventory: [{ weaponId: 12, date: "2026-12-04" }],   // un objet par tirage
  equipped: 12,                                        // ou null
  friends: [ /* cartes reçues (voir §7) */ ],
  prefs: { sound: true }                               // réglages de l'appareil
}
```

Trois règles derrière cette forme :

1. **On ne stocke que des faits, jamais ce qui se calcule.** Pas de champ `xp`, `level`, `streak` ni `currency` :
   ils sont recalculés à chaque `render()` (`totalXp`, `levelFromXp`, `habitStreak`, `currencyBalance`).
   C'est ton choix d'octobre (« derived XP »), appliqué partout. Il n'y a qu'une source de vérité :
   décocher une étape retire bien son XP, et on ne peut pas tricher en cochant / décochant.
2. **Des `id` sur les projets et les habitudes.** Une photo de preuve est rangée ailleurs (IndexedDB) et doit
   retrouver son projet. L'index dans le tableau ne marche pas : supprime le projet 0, et tous les autres changent
   de numéro. `makeId()` combine l'heure et du hasard. Pas `crypto.randomUUID()` : il n'existe qu'en HTTPS ou sur localhost.
3. **Les habitudes sont *dans* un projet** (`project.habits`), comme le veut ton DESIGN.md : « habits are a subbranch of projects ».

---

## 3. Les règles du jeu (`js/rules.js`)

### XP et niveaux

| Action | XP |
|---|---|
| Une étape cochée | 50 (`STEP_XP`, ta valeur) |
| Un jour d'habitude coché | 10 (`HABIT_DAY_XP`) |
| Une semaine où l'objectif d'une habitude est atteint | 150 (`STREAK_WEEK_XP`, « every streak week is 150 xp » de DESIGN.md) |

Passer du niveau n au niveau n+1 coûte n × 100 XP (ta fonction `levelFromXp`, inchangée).
Les 10 XP par jour ne sont pas dans DESIGN.md : je les ai ajoutés pour que cocher son habitude rapporte **tout de suite**
quelque chose. Avec seulement 150 XP par semaine, les jours 1 à 4 ne changeraient rien à l'écran, et un jeu sans
récompense immédiate motive mal. C'est une constante : mets-la à 0 si tu n'en veux pas.

### Habitudes : un objectif par semaine

DESIGN.md dit : « gym everyday, I don't know when I'll need rest ». Une série « tous les jours sans exception » casserait
au premier jour de repos. Chaque habitude a donc un **objectif hebdomadaire** `perWeek` (1 à 7) :

- une **semaine réussie** (lundi → dimanche) = au moins `perWeek` jours cochés ;
- la **série** (🔥) = le nombre de semaines réussies d'affilée ;
- la **semaine en cours ne casse jamais la série** tant qu'elle n'est pas finie : elle ne compte que si son objectif
  est déjà atteint (`habitStreak`, testée avec ces cas).

Avec « Gym, 5 par semaine », tu places tes 2 jours de repos où tu veux. Avec 7, c'est « tous les jours ».

Une habitude ne stocke que `dates`, les jours faits au format `"AAAA-MM-JJ"`. Sur la page Projects, les 7 pastilles
(les 7 derniers jours) permettent de **rattraper un oubli** (« j'ai fait ma séance hier mais pas coché »).

### Les dates, sans piège

- « Aujourd'hui » vient de **ta** fonction `todayString(new Date())`, qui utilise l'heure locale. C'est ce qu'il faut :
  à 00h30 en France, on est bien le lendemain.
- Les calculs sur les dates (`addDays`, `weekStart`, `dayOfWeek`) restent **entièrement en UTC**.
  `new Date("2026-12-04")` vaut minuit UTC, puis on utilise `getUTCDay` / `setUTCDate` / `toISOString`.
  Le changement d'heure (le 25/10, le 29/03) ne peut donc jamais décaler un jour. Un test le vérifie.
- La semaine commence le lundi : `(getUTCDay() + 6) % 7` transforme « dimanche = 0 » en « lundi = 0 ».

### Monnaie et tirages

- +10 💎 par niveau (`currencyEarned`), un tirage coûte 10 💎. Le solde est **calculé** : gagné − dépensé.
  Le niveau 1 donne donc un tirage gratuit (le choix de tes tests).
- Si tu décoches des étapes après avoir dépensé, ton niveau baisse et le solde peut devenir **négatif** : c'est une
  « dette », affichée en rouge, et `canPull` refuse. C'était déjà le comportement de tes tests (`state3` → −10).
- `rollRarity(roll)` : [0 ; 0.6] → 3★, ]0.6 ; 0.9] → 4★, sinon 5★. Ta convention « fermé à droite » est gardée.
  J'ai retiré les conditions redondantes (`nb > 0.6 && …` dans un `else if` est toujours vrai) et le dernier cas
  est devenu un simple `return 5` : avant, un nombre > 1 renvoyait `undefined`.
- `pickWeapon(catalog, rarity, roll)` : parmi les n armes de la rareté, l'arme i couvre ]i/n ; (i+1)/n],
  donc `Math.ceil(roll × n) − 1`, avec `Math.max(0, …)` pour roll = 0. C'est exactement ce que demandaient tes tests
  (0.5 → la 1re arme, 0.6 → la 2e). Le test utilise maintenant un **catalogue de test** et non `weapons.js` :
  le vrai catalogue grossit, et tes valeurs attendues auraient cassé à chaque nouvelle arme.

---

## 4. Le stockage

### Deux endroits, deux usages

| | localStorage (`storage.js`) | IndexedDB (`proofs.js`) |
|---|---|---|
| Contient | `state` (projets, habitudes, inventaire, amis) | Photos et vidéos de preuve, photo de profil |
| Type | Texte seulement (→ `JSON.stringify`) | Vrais fichiers (`Blob`) |
| Taille | ~5 Mo au total | Des centaines de Mo |
| API | Synchrone, simple | Asynchrone (événements, emballés dans des `Promise`) |

Une vidéo en base64 dans localStorage dépasserait la limite dès la première. D'où IndexedDB pour les fichiers.

Dans `proofs.js` :
- `transaction()` transforme l'API à événements d'IndexedDB en `Promise`, pour écrire `await addProof(…)` ;
- les photos sont **réduites à 1600 px** avant d'être rangées (environ 3 Mo → 300 Ko). On les décode via `<img>`, parce que le
  navigateur y applique l'orientation EXIF : sinon certaines photos d'iPhone ressortiraient couchées ;
- les vidéos sont gardées telles quelles ;
- pour afficher un fichier, on crée une adresse `blob:` (`URL.createObjectURL`), qu'on libère ensuite
  (`revokeObjectURL`), sinon la mémoire se remplit.

### Les vieilles sauvegardes : `normalizeState`

Ton téléphone contient un `state` d'octobre : pas d'`id`, pas d'`habits`, et peut-être même pas d'`inventory`.
Le nouveau code planterait dessus (`project.habits.map` sur `undefined`). `normalizeState(saved, makeId)`
reconstruit un `state` **propre, champ par champ** :
- un champ manquant prend sa valeur par défaut ;
- les vieux champs (`level`, `xp`, `xpNeed`) disparaissent ;
- les formes très anciennes sont réparées (projets ou étapes en simple texte, étapes rangées dans `description`, le bug `[[]]`) ;
- les dates invalides et les doublons sont retirés, et un `perWeek` hors 1–7 est remis à 7.

`load()` **ressauvegarde aussitôt** le résultat. Les `id` créés pendant la normalisation doivent rester les mêmes au
prochain chargement, sinon les photos perdraient leur projet. Si le JSON est illisible, une copie est gardée sous
`"Current State (corrupted)"` avant d'écraser. La clé `"Current State"` n'a pas changé : tes données sont reprises telles quelles.

Filet de sécurité de la mise à jour : l'ancienne app ne savait pas exporter. Avant de convertir une sauvegarde d'avant
décembre (reconnaissable à l'absence de `playerId`), `load()` en garde donc une **copie brute** sous
`"Current State (before v1)"`, une seule fois. Si la conversion oubliait quelque chose, l'original serait toujours sur le téléphone.

`normalizeState` reçoit `makeId` en paramètre : les tests lui passent un faux `makeId` qui donne `id1`, `id2`…,
ce qui rend le résultat prévisible.

### Sauvegarde / restauration

Réglages ⚙️ → **Export** crée un fichier JSON du `state`. Sur iPhone, le menu de partage propose « Enregistrer dans Fichiers »,
ailleurs c'est un téléchargement. **Import** vérifie le fichier, le passe dans `normalizeState`, demande confirmation, puis recharge.
Les photos et vidéos ne sont **pas** dans le fichier : trop lourdes, elles restent sur le téléphone.

`navigator.storage.persist()` demande au navigateur de ne pas effacer nos données quand il manque de place.

---

## 5. Hors ligne et mises à jour : le service worker (`sw.js`)

Un service worker est un script qui tourne en arrière-plan, **entre l'app et Internet** : chaque fichier demandé par une
page passe par son événement `fetch`.

### Une version = un cache

- **Installation** : il télécharge toute l'app (la liste `FILES`) dans un cache à son nom : `gamelife-<numéro du commit>`.
  `cache: "reload"` l'oblige à prendre les fichiers chez GitHub. Sinon, le téléphone pourrait ressortir sa copie du cache HTTP
  (GitHub Pages lui dit de garder chaque fichier 10 minutes) et ranger l'ancienne version dans le cache de la nouvelle.
- **Activation** : `skipWaiting()` + `clients.claim()` : la nouvelle version prend la main tout de suite, sans attendre que
  l'app soit fermée. Puis on supprime les anciens caches **qui commencent par `gamelife-`**. Tous tes sites en
  `arthur-portier.github.io/…` partagent le même stockage : on ne touche pas aux caches des autres.
- **« Cache d'abord »** : chaque fichier sort du cache de la version installée. L'ouverture est instantanée, l'app marche sans réseau
  (sous-sol de la salle), et il n'y a jamais de mélange entre ancien et nouveau code (un `home.js` neuf qui appellerait une
  fonction absente d'un vieux `rules.js`).

**Pourquoi ce n'était pas comme ça au début.** La 1re version (commit `04671ab`) servait le cache *et* le rafraîchissait en
douce (« stale-while-revalidate »). La nouveauté n'apparaissait donc qu'à l'ouverture *suivante*. Or, sur iPhone, rouvrir l'app
la ressort de la mémoire sans recharger la page : il fallait la fermer à la main, attendre, la rouvrir. Pas utilisable au quotidien.

### Comment une mise à jour arrive sur ton téléphone

1. Tu pushes. GitHub Actions lance `npm test`. Si c'est vert, il remplace `"dev"` par le numéro du commit dans `sw.js`
   (`.github/workflows/deploy.yml`), puis publie. Si un test échoue, rien n'est publié : ton téléphone garde la version qui marche.
2. Sur le téléphone, deux moments redemandent `sw.js` à GitHub :
   - à **chaque page ouverte** (toucher un onglet = ouvrir une page) : le navigateur le fait tout seul ;
   - à **chaque retour dans l'app** : `pwa.js` appelle `registration.update()` dans `visibilitychange`, parce qu'iOS ne recharge rien.
3. `sw.js` a changé (le numéro), donc le nouveau service worker s'installe et prend la main. Le navigateur envoie
   `controllerchange`, et `pwa.js` recharge la page puis affiche « GameLife updated ✨ ».
4. Sauf si une fenêtre (`<dialog>`) est ouverte, parce que tu pourrais être en train d'écrire. Le rechargement attend alors ton
   prochain retour dans l'app. À part ça, recharger ne perd rien : `save()` est appelé à chaque action.
   La toute première prise de main (app jamais ouverte) n'est pas une mise à jour : `pwa.js` ne recharge pas (`hadWorker`).

⚙️ → tout en bas : « Version a1b2c3d », c'est-à-dire le commit installé sur ce téléphone. Compare-le avec le dernier commit
(`git log -1 --format=%h`). `appVersion()` le lit dans le nom du cache.

⚠️ **Les deux règles à retenir :**
1. Tu ajoutes, renommes ou supprimes un fichier → mets à jour `FILES`. `tests/app.test.js` échoue si un fichier manque
   ou n'existe pas. Un seul fichier introuvable, et `cache.addAll` échoue : la mise à jour ne s'installe pas.
2. Ne touche pas à la ligne `const VERSION = "dev";`. C'est elle que le déploiement remplace, et un test le vérifie.
   Tu n'as plus jamais à changer la version à la main.

`pwa.js` n'enregistre **pas** le service worker sur `localhost` / `127.0.0.1`. Avec le cache, tu verrais l'ancienne version
de ton code à chaque modification, ce qui rend fou pendant le développement. Le mode hors ligne et les mises à jour se testent
donc sur le site en ligne.

---

## 6. Les pages : choix d'interface

- **Barre d'onglets en bas de chaque page.** Une app installée sur iPhone n'a pas de bouton « retour » :
  sans elle, on resterait coincé sur une page.
- **Un seul `<dialog>` pour créer et modifier** un projet (et un pour les habitudes). `editedProject` vaut `null`
  (création) ou le projet modifié. Le bouton « Delete » n'apparaît qu'en modification.
- **Modifier les étapes** = retaper le textarea. `mergeSteps` garde la coche des lignes inchangées, sinon modifier
  un projet ferait perdre l'XP déjà gagnée. Une ligne renommée repart non cochée (testé).
- **Supprimer** demande confirmation et annonce l'XP perdue (« You will lose 150 XP »), puisque l'XP vient des projets.
  Les photos du projet sont supprimées avec lui.
- **Projets terminés** (au moins une étape, toutes cochées) → section repliable « Completed ». On ne les supprime pas :
  leur XP compte toujours. Les projets actifs sont triés par deadline (`"AAAA-MM-JJ"` se compare comme du texte).
- **Toast** (`ui.js`) : chaque action affiche ce qu'elle rapporte (« +50 XP · Level 3! +10 💎 · Project complete! 🏆 »),
  avec un bouton **📷 Proof** juste après avoir coché une étape ou une habitude. C'est le moment où l'on a la preuve
  sous la main (« always put a photo proof »). Le toast utilise `popover` pour rester visible au-dessus d'une fenêtre ouverte.
- **Collection** : toutes les armes sont affichées, celles que tu n'as pas encore en silhouette « ??? ».
  Toucher une arme possédée l'**équipe** : elle apparaît à côté de ton perso sur l'accueil
  (« just me with my stuffs », DESIGN.md).
- **Premier lancement** (pas de sauvegarde) : les réglages s'ouvrent pour choisir un nom et une photo. C'est pensé pour ton ami.
  Tant qu'il n'a pas mis sa photo, il voit ton image par défaut (`images/Code_Generated_Imagev2.jpg`).
- **Retour dans l'app** : un iPhone ne recharge pas une app installée quand on revient dessus. `pwa.js` relance `render()`
  à l'événement `visibilitychange`, pour qu'« aujourd'hui » change bien après minuit.
- **`el(tag, classe, texte)`** (`render.js`) remplace les trios `createElement` + `className` + `textContent`.
  Il utilise toujours `textContent`, jamais `innerHTML` (voir §7).
- **`assetUrl("images/…")`** : un chemin relatif dans le HTML dépend de la page (`index.html` n'est pas dans le même dossier
  que `html/inventory.html`). `new URL("../" + chemin, import.meta.url)` part de l'adresse de `render.js`, qui est la même
  depuis toutes les pages. C'est pour ça que `weapons.js` note maintenant ses images depuis la racine (`images/…`).

---

## 7. Les amis, sans serveur (`js/card.js`)

Un vrai mode en ligne (comptes, synchronisation) demande un serveur ou un service comme Supabase, avec des clés et des
comptes. Ce n'est pas faisable proprement sans toi. En attendant, la page Friends marche **par cartes** :

1. **Share my card** fabrique un résumé de ta progression (niveau, XP, projets, habitudes, armes) : `makeCard`.
2. Ce résumé devient un texte `GL1.xxxxx` (JSON → octets UTF-8 → base64) que tu envoies par Messages / WhatsApp.
   `btoa()` seul plante sur les emoji (« 💪 ») : c'est pourquoi on passe d'abord par `TextEncoder`.
3. Ton ami colle le texte dans **Add a friend**. Le même `id` remplace l'ancienne carte au lieu de la dupliquer
   (`upsertFriend`). Pour voir sa progression à jour, il suffit qu'il renvoie une carte.

**Sécurité** : une carte vient de quelqu'un d'autre, donc on ne lui fait pas confiance. `sanitizeCard` ne garde que les
champs attendus, avec le bon type, et tout s'affiche avec `textContent`. Un titre de projet comme
`<img src=x onerror=…>` reste du texte et ne peut pas exécuter de code dans ta page. C'est testé, dans `tests/card.test.js`
et dans le navigateur.

---

## 8. Les tests

`npm test` lance tout (`node --test`) :

| Fichier | Ce qu'il protège |
|---|---|
| `tests/rules.test.js` | Tes tests d'origine (inchangés, sauf `pickWeapon` → catalogue de test) + dates, habitudes, séries, XP, `mergeSteps`, `nextPullLevel`, `weaponCounts` |
| `tests/card.test.js` | Carte d'ami : contenu, aller-retour avec accents et emoji, texte collé avec des espaces autour, cartes invalides, nettoyage |
| `tests/storage.test.js` | `normalizeState` : sauvegarde d'octobre, formes très anciennes, idempotence (normaliser 2 fois = 1 fois) |
| `tests/weapons.test.js` | Catalogue : `id` uniques, au moins une arme par rareté, images existantes |
| `tests/app.test.js` | **Contrôles de santé** : chaque `getElementById` trouve son `id` dans le HTML, chaque page charge son script, chaque import finit par `.js`, `sw.js` met en cache tous les fichiers (et rien qui n'existe pas), la ligne `VERSION` que le déploiement remplace est toujours là, le manifeste est du JSON valide |

`tests/app.test.js` attrape les erreurs bêtes qui donnent un écran vide dans le navigateur, sans message clair,
alors que `rules.js` est vert. J'ai vérifié qu'il échoue vraiment quand on casse quelque chose exprès.

En plus (hors du dépôt), j'ai piloté un vrai Chrome au format iPhone (390×844 et 375×667) sur environ 145 vérifications :
- premier lancement ;
- création, modification et suppression de projets et d'habitudes, coches et pastilles ;
- photos et vidéos dans la galerie, tirages, équipement ;
- export / import, amis, migration d'une sauvegarde d'octobre et d'une sauvegarde abîmée ;
- mode hors ligne, avec le serveur coupé.

Pour les mises à jour automatiques (§5), 24 vérifications de plus, avec un faux GitHub Pages qui garde lui aussi les fichiers
10 minutes :
- retour dans l'app → rechargement tout seul ;
- fenêtre ouverte → pas de rechargement ;
- changement d'onglet → nouvelle version ;
- hors ligne ;
- passage depuis la version `04671ab` déjà installée sur ton téléphone ;
- données intactes à chaque étape.

---

## 9. Ce que j'ai changé dans ton code existant

- `rules.js` :
  - `rollRarity` simplifiée (même résultat, plus de `undefined` possible) et `pickWeapon` écrite ;
  - `totalXp` compte maintenant les habitudes via `projectXp` (ton test `totalXp(state1) === 150` passe toujours) ;
  - le reste de tes fonctions est intact.
- `storage.js` : réécrit autour de `normalizeState`, même clé `"Current State"`.
- `render.js` : `renderPlayer` affiche aussi la monnaie (en rouge si négative).
- `projects.js` : réécrit (cartes, modification et suppression, habitudes, preuves). Il garde ta structure :
  `<dialog>` + `FormData` + `method="dialog"`, une closure par case à cocher, `replaceChildren` puis `render()`.
- `weapons.js` : chemins d'images depuis la racine, et 11 nouvelles armes (5×3★, 4×4★, 2×5★) en SVG dessinées pour
  GameLife. Tes deux armes 5★ sont inchangées.
- `friends.html` et `inventory.html` étaient des copies de `projects.html` : ce sont maintenant leurs vraies pages.
  `inventory.html` chargeait d'ailleurs `projects.js`.
- `style.css` : tes variables et ta mise en page « un écran, une zone qui défile » sont gardées et étendues.
- `manifeste.json` : `background_color` passe de `green` à la couleur du fond (l'écran de démarrage clignotait en vert),
  et une `description` est ajoutée.

---

## 10. Déployer, installer, mettre à jour

1. `git push` → **GitHub Actions** (`.github/workflows/deploy.yml`) lance les tests, écrit le numéro de version, publie.
   Environ une minute. Suivi : onglet **Actions** du dépôt sur GitHub, ou `gh run watch` dans le terminal. Une croix rouge
   veut dire que rien n'a été publié : clique dessus pour voir le test qui échoue.
   Réglage du dépôt : Settings → Pages → Source = « GitHub Actions ». Avant, c'était « Deploy from a branch », qui
   publiait le dépôt tel quel, sans tests ni numéro de version.
2. **Première installation sur iPhone** : Safari → `https://arthur-portier.github.io/Game-Life/` → Partager → **Sur l'écran d'accueil**.
3. ⚠️ Sur iPhone, l'app installée et Safari ont **chacun leurs données**. Utilise toujours l'app installée.
   Pour passer de l'un à l'autre : Export d'un côté, Import de l'autre.
4. ⚠️ **Ne supprime jamais l'icône pour « réinstaller »** : supprimer l'app de l'écran d'accueil efface ses données.
   Une mise à jour ne demande jamais de réinstaller.
5. **Après un push : rien à faire.** Rouvre l'app. Quelques secondes plus tard, elle se recharge toute seule et affiche
   « GameLife updated ✨ » (§5). Pour vérifier : ⚙️ → « Version … » doit être le dernier commit.
6. Fais un **Export** de temps en temps (⚙️ → Export → Enregistrer dans Fichiers) : c'est ta vraie sauvegarde.
7. Ton ami : même lien, installation, et le premier lancement lui demande son nom et sa photo.

En local : `python3 -m http.server` à la racine, puis `http://localhost:8000` (sans service worker, voir §5).

---

## 11. Idées pour la suite

- **Amis en ligne** (Supabase) : remplacer la carte copiée-collée par une synchronisation automatique.
  `makeCard` donne déjà le bon résumé à envoyer.
- **XP en kg** (DESIGN.md : 50 XP par +5 kg, 100 XP par dizaine) : un `stepXp(step)` dans `rules.js`, testé, utilisé
  par `projectXp`.
- **Pity** du gacha : « 5★ garanti au 20e tirage sans 5★ », calculable depuis `inventory`, sans rien stocker de plus.
- **React** (v2) : la boucle `state → render()` que tu connais maintenant est exactement ce que React automatise.

---

## 12. La refonte « RPG » et les quêtes sans deadline (décembre 2026)

Ta demande : « l'app n'est pas assez agréable pour être utilisée tous les jours », et tu veux suivre ta partie
d'Horizon Zero Dawn **sans deadline**, dans un style **RPG / jeu vidéo**. Voici ce qui a changé et pourquoi.

### Suivre une progression sans deadline

La deadline était déjà facultative, mais une quête sans deadline n'avait rien à montrer à la place (« No deadline »).
Pour un jeu, ce qui motive, c'est **le chemin parcouru** et **la régularité**. D'où :

| Ajout | Où | Pourquoi |
|---|---|---|
| `step.doneOn` (le jour où l'étape est cochée) | `markStep` dans `rules.js` | C'est un **fait** (on le stocke), pas un calcul. Tout le reste en découle. |
| « Last progress yesterday » | `lastProgress` + `relativeDay` | Remplace la deadline : tu vois d'un coup d'œil si tu as délaissé une quête. |
| « +3 this week » | `stepsDoneSince(project, weekStart(today))` | La récompense de la semaine, sans date limite. |
| Tri des quêtes | `compareQuests` | D'abord les deadlines (elles pressent), puis les quêtes libres **les plus récemment avancées** : le jeu auquel tu joues remonte tout seul en haut. |
| La prochaine étape mise en avant | `nextSteps(project, 1)` | Un jeu a 20 à 40 quêtes : la liste complète est repliée (`<details>`), seule la prochaine est en grand. |
| Ajout rapide d'une étape | `addStepForm` (`projects.js`) | Tu débloques une quête que tu n'avais pas notée ? Une ligne, « Add », sans retaper toute la liste. |
| Icône par quête (🎮, 🏋️, 📚…) | `project.icon`, boutons radio dans la fenêtre | On reconnaît ses quêtes sans lire. `normalizeIcon` n'accepte qu'un texte court (un emoji). |

Pourquoi `markStep` renvoie une **nouvelle** étape au lieu de modifier l'ancienne ? Pour rester une fonction pure
(testable sans navigateur). Le handler la range à la même place : `project.steps[index] = markStep(step, done, today)`.
`doneOn` n'existe que sur une étape cochée (décocher l'efface), et `normalizeState` applique la même règle aux vieilles
sauvegardes. Une étape cochée **avant** cette version n'a pas de date : elle compte dans l'XP, mais pas dans
« dernière progression ». C'est honnête, on ne s'invente pas une date.

### L'accueil : la boucle de tous les jours

Le scénario visé : tu finis ta session de jeu, tu ouvres l'app, **un toucher**, c'est noté, et c'est gratifiant.

- **« Quests in progress »** : chaque quête en cours avec sa barre, sa prochaine étape et un gros losange doré.
  Le toucher valide l'étape (`completeStep` dans `home.js`).
- **Undo** dans le toast (accueil **et** page Quests) : un doigt qui glisse ne doit pas coûter une quête cochée par erreur.
  Undo retrouve l'étape par référence (`indexOf`) : si elle a été modifiée entre-temps, il ne fait rien plutôt que de
  défaire la mauvaise. Les deux pages passent par la même fonction, `checkStep` (`ui.js`), pour ne jamais diverger.
- **Anti double toucher** : `render()` remplace le bouton touché par un nouveau qui porte déjà l'étape *suivante* ;
  vérifier `step.done` ne protège donc de rien. `checkStep` ignore toute coche pendant 600 ms après la précédente.
- **L'ordre ne bouge pas sous ton doigt** : `compareQuests` remonterait la quête que tu viens d'avancer, et le toucher
  suivant tomberait sur une autre. `questOrder()` (`render.js`) fige l'ordre tant que la page est ouverte
  (`orderByIds`, testée) et le recalcule à chaque retour dans l'app. Une quête qu'on vient de créer passe devant.
- **« Add a step »** garde le clavier ouvert après un ajout (on remet le focus dans le même geste) et ce que tu as
  commencé à taper survit à un `render()` (`stepDrafts`, un état d'affichage comme `openSteps`).
- Toucher le titre ouvre la carte sur la page Quests (`projects.html#p-<id>`), liste dépliée et carte illuminée.

### Le style RPG (`style.css`)

- **Les cadres** : 8 petits dégradés d'une seule couleur posés aux 4 coins dessinent des équerres dorées,
  comme un HUD de jeu. C'est la variable `--brackets`, déclarée sur `.frame, .card, .panel, dialog` (et pas sur `:root`) :
  une variable qui en utilise une autre est calculée là où elle est déclarée, donc la déclarer sur l'élément permet
  aux cartes d'avoir des coins plus discrets (`--bracket-color`).
- **La police Cinzel** (titres, boutons, onglets) est **dans le dépôt** (`fonts/`, licence libre SIL OFL dans `fonts/OFL.txt`) :
  une police chargée depuis Google ne marcherait pas hors ligne. Le texte courant reste la police du système (lisible).
- **La barre d'XP** : graduations tous les 10 % (`repeating-linear-gradient`), un reflet qui passe (`::after` animé).
- **Les cases à cocher** deviennent des losanges (`appearance: none` + `rotate(45deg)`), dorés une fois cochés.
- **Les icônes d'onglets** (`images/icons/*.svg`) sont dessinées pour l'app (aucune image d'un vrai jeu) et utilisées
  comme **pochoir** (`mask`) : leur couleur vient de `currentColor`, donc l'onglet actif les rend dorées.
- **Rien de copié d'Horizon** : ni logo, ni image, ni nom. C'est une ambiance « menu de RPG » originale.

### Les effets (`js/fx.js`)

- **« +50 XP » qui s'envole** et des étincelles, depuis la case touchée. La position est mesurée **avant** `render()`,
  parce que `render()` recrée la liste : l'ancienne case n'est plus à l'écran et n'a plus de position.
- **Écran « LEVEL UP » / « QUEST COMPLETE »** : un `popover`, pour passer au-dessus de tout (même d'une fenêtre ouverte).
  Il se ferme d'un toucher ou tout seul.
- **Les sons** sont fabriqués par le navigateur (Web Audio : un oscillateur par note), pas des fichiers : rien à télécharger.
  `navigator.audioSession.type = "ambient"` : sur iPhone, ils **respectent le bouton silencieux** et ne coupent pas ta musique.
  Réglage ⚙️ → Sound (stocké dans `state.prefs`).
- `prefers-reduced-motion` (Réglages → Accessibilité → Animation) coupe les animations décoratives.

Ce qui est **testé** (`npm test`, 63 tests) : toutes les nouvelles règles (`markStep`, `nextSteps`, `lastProgress`,
`lastStepDone`, `stepsDoneSince`, `relativeDay` y compris au changement d'heure, `compareQuests`, `orderByIds`,
`isProjectFinished`), la migration (`icon`, `doneOn`, `prefs`) et l'icône des cartes d'amis.
Le reste (DOM, sons, animations) a été vérifié dans Chrome avec un écran d'iPhone simulé (375×667 et 390×844) :
24 contrôles sur les nouveautés (double toucher, Undo, ordre figé, focus du champ, lien depuis l'accueil, police, icônes),
le banc de la v1 (149 contrôles) adapté aux nouveaux textes, des captures de chaque écran, aucune erreur dans la console.
Une relecture en 4 angles (logique JS, iPhone/PWA, données, visuel) a trouvé 18 problèmes réels, tous corrigés.
