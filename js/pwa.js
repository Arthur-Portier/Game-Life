// Ce qui fait que GameLife se comporte comme une vraie app installée, sur toutes les pages.
// À appeler une fois par page, avec la fonction render() de la page.
export function setupApp(render){
    registerServiceWorker();
    // Demande au navigateur de ne pas effacer nos données s'il manque de place.
    navigator.storage?.persist?.().catch(() => {});
    // Sur iPhone, l'app installée n'est pas rechargée quand on revient dessus :
    // on redessine, pour que « aujourd'hui » soit le bon jour si minuit est passé.
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible"){
            render();
        }
    });
    // Page ressortie du cache « retour arrière » du navigateur : son state est périmé.
    window.addEventListener("pageshow", event => {
        if (event.persisted){
            location.reload();
        }
    });
}

// Service worker = mode hors ligne (voir sw.js).
// Pas en local : avec le cache, tu verrais l'ancienne version de ton code après chaque modif.
function registerServiceWorker(){
    const isLocal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if (!("serviceWorker" in navigator) || isLocal){
        return;
    }
    navigator.serviceWorker.register(new URL("../sw.js", import.meta.url).href)
    .catch(error => console.warn("Service worker:", error));
}
