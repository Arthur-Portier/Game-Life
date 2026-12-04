// Effets « jeu vidéo » : sons, « +50 XP » qui s'envole, éclats, écran de level-up.
// Rien ici ne touche à state : ce sont des effets d'affichage, déclenchés APRÈS save() + render().
// Les animations elles-mêmes sont dans style.css (section « Effets ») ; ce fichier crée les éléments
// et les retire quand l'animation est finie.

//#region sons

// Les sons sont fabriqués par le navigateur (Web Audio), pas des fichiers : rien à télécharger,
// marche hors ligne. Une note = un oscillateur (une onde) dont on monte puis baisse le volume.

let soundOn = true;
let audio = null;

// Appelé par chaque page après load(), et quand tu changes le réglage.
export function setSound(enabled){
    soundOn = enabled;
}

function context(){
    if (audio === null){
        const AudioContext = window.AudioContext ?? window.webkitAudioContext;
        if (AudioContext === undefined){
            return null;
        }
        // iPhone : « ambient » = respecte le bouton silencieux et ne coupe pas ta musique.
        if (navigator.audioSession){
            navigator.audioSession.type = "ambient";
        }
        audio = new AudioContext();
    }
    // Safari met le son en pause tant qu'il n'y a pas eu de geste : on le relance à chaque fois
    // (on est toujours dans un clic ou une coche quand on joue un son).
    if (audio.state === "suspended"){
        audio.resume().catch(() => {});
    }
    return audio;
}

// notes = [[fréquence en Hz, départ en s, durée en s], …]
function play(notes, { type = "triangle", volume = 0.12 } = {}){
    if (!soundOn){
        return;
    }
    const ctx = context();
    if (ctx === null){
        return;
    }
    const now = ctx.currentTime + 0.01;
    for (const [frequency, start, duration] of notes){
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = type;
        oscillator.frequency.value = frequency;
        // attaque rapide, puis décroissance : un « ding » plutôt qu'un « bip » plat
        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.exponentialRampToValueAtTime(volume, now + start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
        oscillator.connect(gain).connect(ctx.destination);
        oscillator.start(now + start);
        oscillator.stop(now + start + duration + 0.05);
    }
}

// Fréquences des notes (La 440 Hz) utilisées ci-dessous.
const C5 = 523.25, E5 = 659.25, G5 = 783.99, A5 = 880, C6 = 1046.5, E6 = 1318.5, G6 = 1568, G4 = 392;

const SOUNDS = {
    check: () => play([[E6, 0, 0.12], [A5 * 2, 0.06, 0.18]], { type: "sine", volume: 0.08 }),
    uncheck: () => play([[G4, 0, 0.12]], { type: "sine", volume: 0.05 }),
    level: () => {
        play([[C5, 0, 0.2], [E5, 0.09, 0.2], [G5, 0.18, 0.2], [C6, 0.27, 0.6]]);
        play([[E6, 0.27, 0.5], [G6, 0.36, 0.6]], { type: "sine", volume: 0.05 });
    },
    quest: () => {
        play([[G4, 0, 0.18], [C5, 0.14, 0.18], [E5, 0.28, 0.18], [G5, 0.42, 0.7]]);
        play([[C6, 0.42, 0.7], [E6, 0.56, 0.6]], { type: "sine", volume: 0.05 });
    },
    pull: () => play([[G5, 0, 0.1], [C6, 0.08, 0.1], [E6, 0.16, 0.3]], { type: "sine", volume: 0.07 }),
    legendary: () => {
        play([[C5, 0, 0.9], [E5, 0, 0.9], [G5, 0, 0.9]], { volume: 0.06 });
        play([[C6, 0.12, 0.15], [E6, 0.24, 0.15], [G6, 0.36, 0.8]], { type: "sine", volume: 0.07 });
    },
};

export function playSound(name){
    try {
        SOUNDS[name]?.();
    }
    catch (error){
        console.warn(error); // un son raté ne doit jamais casser l'action
    }
}

//#endregion

//#region effets visuels

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Un élément d'effet, posé dans <body>, qui se retire tout seul à la fin de son animation.
// (setTimeout en plus : si l'animation est coupée, l'élément ne doit pas rester pour toujours.)
function spawn(className, x, y, text = ""){
    const element = document.createElement("span");
    element.className = className;
    element.setAttribute("aria-hidden", "true");
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
    element.textContent = text;
    document.body.append(element);
    const remove = () => element.remove();
    element.addEventListener("animationend", remove, { once: true });
    setTimeout(remove, 2000);
    return element;
}

// « +50 XP » qui monte depuis la case cochée. origin = getBoundingClientRect() pris AVANT render()
// (render() recrée la liste : l'ancienne case n'est plus à l'écran et n'a plus de position).
export function floatText(origin, text, kind = "gain"){
    if (!origin || origin.width === 0){
        return;
    }
    spawn(`fx-float ${kind}`, origin.left + origin.width / 2, origin.top, text);
}

// Petit éclat d'étincelles autour de la case cochée.
export function burst(origin){
    if (!origin || origin.width === 0 || reducedMotion()){
        return;
    }
    const x = origin.left + origin.width / 2;
    const y = origin.top + origin.height / 2;
    const count = 10;
    for (let i = 0; i < count; i++){
        const spark = spawn("fx-spark", x, y);
        const angle = (i / count) * 2 * Math.PI;
        const distance = 26 + (i % 3) * 10;
        // La direction de chaque étincelle passe par des variables CSS, lues par l'animation.
        spark.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
        spark.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
    }
}

// Écran plein « LEVEL UP » / « QUEST COMPLETE ». Se ferme d'un toucher ou tout seul.
// kind = "level" | "quest" ; big = le grand texte (le niveau, ou le titre de la quête).
let overlay = null;
let overlayTimer = 0;

export function celebrate({ kind, kicker, big, lines = [] }){
    if (overlay === null){
        overlay = document.createElement("div");
        overlay.className = "celebrate";
        overlay.setAttribute("role", "alert"); // VoiceOver le lit
        if (typeof overlay.showPopover === "function"){
            overlay.popover = "manual"; // au-dessus de tout, même d'un <dialog> ouvert
        }
        overlay.addEventListener("click", hideCelebration);
        document.body.append(overlay);
    }
    const card = document.createElement("div");
    card.className = "celebrate-card";
    const kickerLine = document.createElement("p");
    kickerLine.className = "celebrate-kicker";
    kickerLine.textContent = kicker;
    const bigLine = document.createElement("p");
    bigLine.className = "celebrate-big";
    bigLine.textContent = big;
    card.append(kickerLine, bigLine);
    for (const line of lines){
        const p = document.createElement("p");
        p.className = "celebrate-line";
        p.textContent = line;
        card.append(p);
    }
    const hint = document.createElement("p");
    hint.className = "celebrate-hint";
    hint.textContent = "Tap to continue";
    card.append(hint);
    const rays = document.createElement("div");
    rays.className = "celebrate-rays";
    overlay.replaceChildren(rays, card);
    overlay.dataset.kind = kind;
    if (typeof overlay.showPopover === "function" && !overlay.matches(":popover-open")){
        overlay.showPopover();
    }
    overlay.classList.add("visible");
    playSound(kind === "quest" ? "quest" : "level");
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(hideCelebration, 3500);
}

export function hideCelebration(){
    clearTimeout(overlayTimer);
    if (overlay === null){
        return;
    }
    overlay.classList.remove("visible");
    if (typeof overlay.hidePopover === "function" && overlay.matches(":popover-open")){
        overlay.hidePopover();
    }
}

//#endregion
