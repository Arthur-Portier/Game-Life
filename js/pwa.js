// Ce qui fait que GameLife se comporte comme une vraie app installée, sur toutes les pages.
// À appeler une fois par page, avec la fonction render() de la page.
import { showToast } from "./ui.js";

const CACHE_PREFIX = "gamelife-"; // le même que dans sw.js
const JUST_UPDATED = "GameLife just updated"; // (sessionStorage) posé juste avant de recharger pour une mise à jour

let registration = null; // le service worker enregistré (reste null en local)
let updateReady = false; // une nouvelle version a pris la main : il ne reste qu'à recharger la page

export function setupApp(render){
    registerServiceWorker();
    // Demande au navigateur de ne pas effacer nos données s'il manque de place.
    navigator.storage?.persist?.().catch(() => {});
    // Sur iPhone, l'app installée n'est pas rechargée quand on revient dessus : la page reste
    // telle quelle en mémoire. Donc à chaque retour : on redessine (« aujourd'hui » a peut-être
    // changé si minuit est passé) et on regarde si une nouvelle version est en ligne.
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible"){
            render();
            checkForUpdate();
        }
    });
    // Page ressortie du cache « retour arrière » du navigateur : son state est périmé.
    window.addEventListener("pageshow", event => {
        if (event.persisted){
            location.reload();
        }
    });
    announceUpdate();
}

// Numéro de la version installée (le commit), lu dans le nom du cache : « gamelife-a1b2c3d ».
// "dev" en local, où il n'y a pas de service worker.
export async function appVersion(){
    const names = "caches" in window ? await caches.keys() : [];
    const name = names.find(key => key.startsWith(CACHE_PREFIX));
    return name === undefined ? "dev" : name.slice(CACHE_PREFIX.length);
}

// Service worker = mode hors ligne + mises à jour (voir sw.js).
// Pas en local : avec le cache, tu verrais l'ancienne version de ton code après chaque modif.
function registerServiceWorker(){
    const isLocal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if (!("serviceWorker" in navigator) || isLocal){
        return;
    }
    // "controllerchange" = un nouveau service worker vient de prendre la main sur cette page.
    // La toute première fois (app jamais ouverte), ce n'est pas une mise à jour : la page est déjà la bonne.
    let hadWorker = navigator.serviceWorker.controller !== null;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (hadWorker){
            updateReady = true;
            reloadIfSafe();
        }
        hadWorker = true;
    });
    navigator.serviceWorker.register(new URL("../sw.js", import.meta.url).href)
    .then(result => {
        registration = result;
    })
    .catch(error => console.warn("Service worker:", error));
}

function checkForUpdate(){
    if (updateReady){
        reloadIfSafe(); // la mise à jour attendait que tu fermes une fenêtre
        return;
    }
    // Redemande sw.js à GitHub. S'il a changé (nouveau numéro de version), le nouveau service
    // worker s'installe et prend la main : "controllerchange" ci-dessus recharge alors la page.
    registration?.update().catch(() => {}); // hors ligne : on réessaiera au prochain retour
}

// Recharger ne perd rien : tout est sauvegardé à chaque action. Sauf un formulaire en cours de
// saisie : si une fenêtre (<dialog>) est ouverte, on attend le prochain retour dans l'app.
function reloadIfSafe(){
    if (document.visibilityState !== "visible" || document.querySelector("dialog[open]") !== null){
        return;
    }
    sessionStorage.setItem(JUST_UPDATED, "yes");
    location.reload();
}

// Juste après ce rechargement : un petit message, pour que tu saches que la mise à jour est arrivée.
async function announceUpdate(){
    if (sessionStorage.getItem(JUST_UPDATED) === null){
        return;
    }
    sessionStorage.removeItem(JUST_UPDATED);
    showToast(`GameLife updated ✨ (${await appVersion()})`);
}
