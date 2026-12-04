// Interactions partagées par plusieurs pages : messages (toast), annonce de l'XP gagnée,
// ajout d'une preuve photo/vidéo, et cocher une habitude.
import { levelFromXp, currencyEarned, todayString, totalXp, setDateDone, habitWeekCount } from "./rules.js";
import { save } from "./storage.js";
import { addProof } from "./proofs.js";

//#region toast : petit message en bas de l'écran, avec un bouton d'action optionnel

let toast = null;
let toastTimer = 0;
// popover = « couche du dessus » du navigateur : le toast reste visible
// même au-dessus d'un <dialog> ouvert (sinon il serait caché derrière son fond noir).
const canPopover = typeof HTMLElement.prototype.showPopover === "function";

export function showToast(message, action = null){
    if (toast === null){
        toast = document.createElement("div");
        toast.className = "toast";
        toast.setAttribute("role", "status"); // lu à voix haute par VoiceOver
        if (canPopover){
            toast.popover = "manual";
        }
        document.body.append(toast);
    }
    const text = document.createElement("span");
    text.textContent = message;
    toast.replaceChildren(text);
    if (action !== null){
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = action.label;
        button.addEventListener("click", () => {
            hideToast();
            action.onClick();
        });
        toast.append(button);
    }
    if (canPopover){
        if (toast.matches(":popover-open")){
            toast.hidePopover(); // le rouvrir le remet tout en haut de la pile
        }
        toast.showPopover();
    }
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, action !== null ? 6000 : 3000);
}

function hideToast(){
    if (toast === null){
        return;
    }
    toast.classList.remove("visible");
    if (canPopover && toast.matches(":popover-open")){
        toast.hidePopover();
    }
}

// Compare l'XP avant/après une action et dit ce qui a changé : gain, perte, niveau, monnaie.
export function announceXp(xpBefore, xpAfter, { note = "", action = null } = {}){
    const parts = [];
    const delta = xpAfter - xpBefore;
    if (delta !== 0){
        parts.push(`${delta > 0 ? "+" : ""}${delta} XP`);
    }
    const levelBefore = levelFromXp(xpBefore).level;
    const levelAfter = levelFromXp(xpAfter).level;
    if (levelAfter > levelBefore){
        parts.push(`Level ${levelAfter}! +${currencyEarned(levelAfter) - currencyEarned(levelBefore)} 💎`);
    }
    else if (levelAfter < levelBefore){
        parts.push(`Back to level ${levelAfter}`);
    }
    if (note !== ""){
        parts.push(note);
    }
    if (parts.length > 0){
        showToast(parts.join(" · "), action);
    }
}

//#endregion

//#region preuves (photos / vidéos)

let picker = null;
let pickerContext = null;

// Ouvre le sélecteur de l'iPhone (appareil photo, photothèque, fichiers).
// context = { projectId, label, onSaved }
export function pickProof(context){
    if (picker === null){
        picker = document.createElement("input");
        picker.type = "file";
        picker.accept = "image/*,video/*";
        picker.className = "visually-hidden";
        picker.addEventListener("change", saveChosenProof);
        document.body.append(picker);
    }
    pickerContext = context;
    picker.value = ""; // sinon, rechoisir le même fichier ne déclencherait pas "change"
    picker.click();    // marche car on est encore dans le clic de l'utilisateur
}

async function saveChosenProof(){
    const file = picker.files[0];
    const context = pickerContext;
    if (file === undefined || context === null){
        return;
    }
    showToast("Saving proof…");
    try {
        await addProof({ projectId: context.projectId, label: context.label, date: todayString(new Date()), file });
        showToast("Proof saved 📷");
        context.onSaved?.();
    }
    catch (error){
        console.error(error);
        showToast("Couldn't save the proof 😕");
    }
}

// Le bouton « 📷 Proof » proposé dans le toast juste après avoir coché quelque chose.
export function proofAction(projectId, label, onSaved){
    return { label: "📷 Proof", onClick: () => pickProof({ projectId, label, onSaved }) };
}

//#endregion

//#region habitudes

// Cocher / décocher un jour d'une habitude (accueil + page Projects) :
// modifier state → save → render → dire ce que ça a rapporté.
export function setHabitDay(state, project, habit, date, done, render){
    const xpBefore = totalXp(state);
    const weekBefore = habitWeekCount(habit, date);
    habit.dates = setDateDone(habit.dates, date, done);
    save(state);
    render();
    const goalReached = weekBefore < habit.perWeek && habitWeekCount(habit, date) >= habit.perWeek;
    const isToday = date === todayString(new Date());
    announceXp(xpBefore, totalXp(state), {
        note: goalReached ? "Week goal reached! 🔥" : "",
        action: done && isToday ? proofAction(project.id, habit.title, render) : null,
    });
}

//#endregion
