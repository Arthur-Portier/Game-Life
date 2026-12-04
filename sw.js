// Service worker : rend GameLife utilisable sans réseau (salle de sport au sous-sol…).
// C'est un script à part, qui tourne en arrière-plan entre l'app et Internet : chaque
// fichier demandé par une page passe par l'événement "fetch" ci-dessous.
//
// Stratégie « stale-while-revalidate » : on répond tout de suite avec la copie en cache
// (l'app s'ouvre instantanément, même hors ligne), et en parallèle on va chercher la
// nouvelle version sur le réseau pour la prochaine ouverture.
// Conséquence : après un push, la nouvelle version apparaît à la 2e ouverture de l'app.
//
// ⚠ Si tu ajoutes, renommes ou supprimes un fichier de l'app : mets à jour FILES
//   (tests/sw.test.js vérifie la liste) et change VERSION pour jeter l'ancien cache.

const VERSION = "gamelife-v1";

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
    "images/Code_Generated_Imagev2.jpg",
    "images/Liberty.png",
    "images/Mort-du-loup.png",
    "images/gojo-192.png",
    "images/gojo-512.png",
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

// Installation : on télécharge toute l'app d'un coup dans le cache.
// (Si un seul fichier manque, addAll échoue et le service worker ne s'installe pas.)
self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(VERSION)
        .then(cache => cache.addAll(FILES))
        .then(() => self.skipWaiting()) // pas besoin d'attendre que les anciens onglets soient fermés
    );
});

// Activation : on supprime les caches des anciennes versions.
self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
        .then(keys => Promise.all(keys.filter(key => key !== VERSION).map(key => caches.delete(key))))
        .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", event => {
    const url = new URL(event.request.url);
    // On ne touche qu'aux GET de notre propre site.
    if (event.request.method !== "GET" || url.origin !== location.origin){
        return;
    }
    event.respondWith(staleWhileRevalidate(event));
});

async function staleWhileRevalidate(event){
    const cache = await caches.open(VERSION);
    const cached = await cache.match(event.request);
    // cache: "no-cache" : on redemande au serveur s'il y a du neuf, au lieu d'accepter
    // la copie du cache HTTP du navigateur (GitHub Pages la garde 10 minutes).
    // On passe l'URL (pas la requête) : une requête de navigation ne peut pas être recopiée avec des options.
    const fresh = fetch(event.request.url, { cache: "no-cache" }).then(async response => {
        if (response.ok){
            await cache.put(event.request, response.clone()); // clone : un corps de réponse ne se lit qu'une fois
        }
        return response;
    });
    if (cached){
        event.waitUntil(fresh.catch(() => {})); // hors ligne : pas grave, on a la copie
        return cached;
    }
    return fresh;
}
