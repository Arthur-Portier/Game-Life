// Interactions partagées par plusieurs pages : messages (toast), annonce de l'XP gagnée,
// ajout d'une preuve photo/vidéo, et cocher une habitude.
import { levelFromXp, currencyEarned, todayString, totalXp, setDateDone, habitWeekCount, markStep, isProjectFinished } from "./rules.js";
import { save } from "./storage.js";
import { addProof } from "./proofs.js";
import { celebrate, hideCelebration, floatText, burst, playSound } from "./fx.js";

//#region toast : petit message en bas de l'écran, avec un ou plusieurs boutons d'action optionnels

let toast = null;
let toastTimer = 0;
// popover = « couche du dessus » du navigateur : le toast reste visible
// même au-dessus d'un <dialog> ouvert (sinon il serait caché derrière son fond noir).
const canPopover = typeof HTMLElement.prototype.showPopover === "function";

// action = null, un bouton {label, onClick}, ou une liste de boutons (ex. « Undo » + « 📷 Proof »).
export function showToast(message, action = null){
    const actions = action === null ? [] : [action].flat();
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
    for (const { label, onClick } of actions){
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", () => {
            hideToast();
            onClick();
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
    toastTimer = setTimeout(hideToast, actions.length > 0 ? 6000 : 3000);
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
// Options :
// - origin : position (getBoundingClientRect) de ce qu'on vient de toucher → « +50 XP » s'envole de là ;
// - questDone : titre de la quête que cette action vient de terminer → écran « Quest complete » ;
// - note / action : texte et bouton(s) en plus dans le toast.
export function announceXp(xpBefore, xpAfter, { note = "", action = null, origin = null, questDone = "" } = {}){
    const parts = [];
    const delta = xpAfter - xpBefore;
    const levelBefore = levelFromXp(xpBefore).level;
    const levelAfter = levelFromXp(xpAfter).level;
    const gems = currencyEarned(levelAfter) - currencyEarned(levelBefore);
    const celebrating = questDone !== "" || levelAfter > levelBefore;
    if (delta < 0){
        hideCelebration(); // Undo / décocher : l'écran « Quest complete » n'a plus lieu d'être
    }
    if (delta !== 0){
        const text = `${delta > 0 ? "+" : ""}${delta} XP`;
        // L'XP s'envole depuis la case touchée ; sinon (ou sous un écran de fête qui la cacherait) elle va dans le toast.
        if (origin !== null && !celebrating){
            floatText(origin, text, delta > 0 ? "gain" : "loss");
            if (delta > 0){
                burst(origin);
            }
        }
        else {
            parts.push(text);
        }
    }
    if (questDone !== ""){
        celebrate({
            kind: "quest",
            kicker: "Quest complete",
            big: questDone,
            lines: levelAfter > levelBefore ? [`Level ${levelAfter} reached · +${gems} 💎`] : [`+${delta} XP`],
        });
    }
    else if (levelAfter > levelBefore){
        celebrate({ kind: "level", kicker: "Level up", big: String(levelAfter), lines: [`+${gems} 💎 · a new pull awaits`] });
    }
    else if (origin !== null){
        playSound(delta >= 0 ? "check" : "uncheck");
    }
    if (levelAfter > levelBefore){
        parts.push(`Level ${levelAfter}! +${gems} 💎`);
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

//#region étapes : cocher, décocher, annuler (accueil + page Quests)

// Un double toucher rapide ne doit valider qu'UNE étape. Vérifier « step.done » ne suffit pas :
// render() remplace aussitôt le bouton touché par un nouveau, qui porte déjà l'étape SUIVANTE.
// Donc : après une coche, on ignore toute autre coche pendant un court instant, sur toute la page.
const TAP_LOCK_MS = 600;
let tapLockUntil = 0;

// Coche (isDone = true) ou décoche une étape : markStep → save → render → effets + toast.
// Le toast d'une coche propose « Undo » (un doigt qui glisse) et « 📷 Proof ».
// Renvoie false si le toucher a été ignoré (la page remet alors sa case dans le bon état).
export function checkStep(state, project, step, isDone, render, origin = null){
    const index = project.steps.indexOf(step);
    if (index === -1 || step.done === isDone || performance.now() < tapLockUntil){
        return false;
    }
    tapLockUntil = performance.now() + TAP_LOCK_MS;
    const today = todayString(new Date());
    const xpBefore = totalXp(state);
    const wasFinished = isProjectFinished(project);
    const changed = markStep(step, isDone, today);
    project.steps[index] = changed;
    save(state);
    render();
    if (!isDone){
        announceXp(xpBefore, totalXp(state), { origin });
        return true;
    }
    const undo = { label: "Undo", onClick: () => {
        const at = project.steps.indexOf(changed);
        if (at === -1){
            return; // l'étape a été modifiée entre-temps : on ne défait pas autre chose à sa place
        }
        const xpNow = totalXp(state);
        project.steps[at] = markStep(changed, false, today);
        save(state);
        render();
        announceXp(xpNow, totalXp(state), { note: "Undone" });
    } };
    announceXp(xpBefore, totalXp(state), {
        origin,
        questDone: !wasFinished && isProjectFinished(project) ? project.title : "",
        note: `✓ ${step.text}`,
        action: [undo, proofAction(project.id, step.text, render)],
    });
    return true;
}

//#endregion

//#region habitudes

// Cocher / décocher un jour d'une habitude (accueil + page Projects) :
// modifier state → save → render → dire ce que ça a rapporté.
// origin : position de la case touchée, pour l'effet « +10 XP » (voir announceXp).
export function setHabitDay(state, project, habit, date, done, render, origin = null){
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
        origin,
    });
}

//#endregion
