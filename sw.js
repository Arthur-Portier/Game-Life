// Service worker : rend GameLife utilisable sans réseau (salle de sport au sous-sol…) et le
// met à jour tout seul. C'est un script à part, qui tourne en arrière-plan entre l'app et
// Internet : chaque fichier demandé par une page passe par l'événement "fetch" ci-dessous.
//
// Une version = un cache. À l'installation, toute l'app est téléchargée dans le cache de sa
// version ; ensuite chaque fichier en sort directement (instantané, et marche hors ligne).
//
// Comment une mise à jour arrive sur ton téléphone :
// 1. tu pushes : GitHub Actions lance les tests, écrit le numéro du commit dans VERSION
//    (.github/workflows/deploy.yml), puis met le site en ligne ;
// 2. le téléphone redemande sw.js à chaque page ouverte et à chaque retour dans l'app (pwa.js) :
//    VERSION a changé, donc c'est un nouveau service worker ;
// 3. il télécharge la nouvelle version dans un cache neuf, prend la main, et pwa.js recharge la page.
//
// ⚠ Si tu ajoutes, renommes ou supprimes un fichier de l'app : mets à jour FILES
//   (tests/app.test.js vérifie la liste).

const VERSION = "dev"; // ne pas toucher : le déploiement remplace "dev" par le numéro du commit
const CACHE = `gamelife-${VERSION}`;

// Chemins relatifs à ce fichier, donc à la racine du site (/Game-Life/ sur GitHub Pages).
const FILES = [
    "./",
    "index.html",
    "style.css",
    "manifeste.json",
    "html/projects.html",
    "html/inventory.html",
    "html/friends.html",
    "js/card.js",
    "js/friends.js",
    "js/fx.js",
    "js/home.js",
    "js/inventory.js",
    "js/projects.js",
    "js/proofs.js",
    "js/pwa.js",
    "js/render.js",
    "js/rules.js",
    "js/storage.js",
    "js/ui.js",
    "js/weapons.js",
    "fonts/Cinzel.ttf",
    "fonts/OFL.txt",
    "images/Code_Generated_Imagev2.jpg",
    "images/Liberty.png",
    "images/Mort-du-loup.png",
    "images/gojo-192.png",
    "images/gojo-512.png",
    "images/icons/armory.svg",
    "images/icons/gear.svg",
    "images/icons/guild.svg",
    "images/icons/hero.svg",
    "images/icons/quests.svg",
    "images/weapons/ashwood-spear.svg",
    "images/weapons/crescent-bow.svg",
    "images/weapons/ember-axe.svg",
    "images/weapons/glacier-pike.svg",
    "images/weapons/iron-axe.svg",
    "images/weapons/oak-sword.svg",
    "images/weapons/rusty-dagger.svg",
    "images/weapons/solar-greatsword.svg",
    "images/weapons/thunder-edge.svg",
    "images/weapons/void-scythe.svg",
    "images/weapons/yew-bow.svg",
];

// Installation : on télécharge toute l'app dans le cache de cette version.
// cache: "reload" = directement depuis GitHub. Sans ça, le téléphone pourrait ressortir sa copie
// du cache HTTP (GitHub Pages lui dit de garder chaque fichier 10 minutes), donc l'ancienne version.
// Si un seul fichier manque, addAll échoue : rien n'est installé, l'ancienne version reste intacte.
self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE)
        .then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: "reload" }))))
        .then(() => self.skipWaiting()) // prendre la main tout de suite, sans attendre que l'app soit fermée
    );
});

// Activation : on supprime les caches de NOS anciennes versions. Seulement les nôtres :
// tous tes sites en arthur-portier.github.io/… partagent le même stockage.
self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
        .then(keys => Promise.all(keys
            .filter(key => key.startsWith("gamelife-") && key !== CACHE)
            .map(key => caches.delete(key))))
        .then(() => self.clients.claim()) // les pages déjà ouvertes passent sous ce service worker
    );
});

// « Cache d'abord » : chaque fichier sort du cache de cette version. Toujours un ensemble
// cohérent (jamais un mélange d'ancien et de nouveau code). Le réseau ne sert que pour un
// fichier qui n'est pas dans FILES.
self.addEventListener("fetch", event => {
    const url = new URL(event.request.url);
    // On ne touche qu'aux GET de notre propre site.
    if (event.request.method !== "GET" || url.origin !== location.origin){
        return;
    }
    event.respondWith(
        caches.open(CACHE)
        .then(cache => cache.match(event.request))
        .then(cached => cached ?? fetch(event.request))
    );
});
