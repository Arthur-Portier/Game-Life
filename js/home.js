import { load, save, hasSavedState, normalizeState, makeId } from "./storage.js";
import { todayString, weaponCounts, isProjectFinished, nextSteps, projectProgress, percentDone, lastProgress, relativeDay } from "./rules.js";
import { renderPlayer, assetUrl, habitRow, el, questIcon, questOrder } from "./render.js";
import { setHabitDay, showToast, checkStep } from "./ui.js";
import { setSound } from "./fx.js";
import { loadAvatar, saveAvatar, deleteAvatar } from "./proofs.js";
import { weapons } from "./weapons.js";
import { setupApp, appVersion } from "./pwa.js";

const firstLaunch = !hasSavedState(); // à lire AVANT load(), qui sauvegarde
const state = load();
setSound(state.prefs.sound);

const ordered = questOrder();

const DEFAULT_PICTURE = "images/Code_Generated_Imagev2.jpg";

//#region render

function render(){
    renderPlayer(state);
    const nickname = document.getElementById("nickname");
    nickname.textContent = state.nickname;
    nickname.hidden = state.nickname === "";
    renderEquipped();
    renderQuests();
    renderToday();
}

// Les quêtes en cours (au moins une étape à faire), avec leur prochaine étape à valider d'un geste.
// C'est l'écran que tu ouvres après une session de jeu : un toucher, et la quête avance.
function renderQuests(){
    const today = todayString(new Date());
    const active = ordered(state.projects.filter(project => project.steps.length > 0 && !isProjectFinished(project)));
    document.getElementById("home-quests").replaceChildren(...active.map(project => questRow(project, today)));
    document.getElementById("quests-empty").hidden = active.length > 0;
}

function questRow(project, today){
    const row = el("li", "quest-row");
    const { done, total } = projectProgress(project);
    const percent = Math.floor(percentDone(done, total));

    // Toucher la quête ouvre sa carte sur la page Quests (#p-<id> : voir projects.js).
    const link = el("a", "quest-link");
    link.href = `html/projects.html#p-${project.id}`;
    const title = el("span", "quest-title");
    title.append(el("span", "quest-icon", questIcon(project)), el("span", "", project.title));
    const bar = el("span", "mini-bar");
    const fill = el("span", "mini-fill");
    fill.style.width = `${percent}%`;
    bar.append(fill);
    const [next] = nextSteps(project, 1);
    const last = lastProgress(project);
    const meta = el("span", "quest-meta", `${done}/${total} · ${percent}%${last ? ` · ${relativeDay(last, today)}` : ""}`);
    link.append(title, bar, el("span", "quest-next", next.text), meta);

    const check = el("button", "rune-button");
    check.type = "button";
    check.setAttribute("aria-label", `Done: ${next.text}`);
    // checkStep (ui.js) : coche, Undo dans le toast, et protection contre le double toucher.
    check.addEventListener("click", () => checkStep(state, project, next, true, render, check.getBoundingClientRect()));
    row.append(link, check);
    return row;
}

// « Juste moi avec mes stuffs » (DESIGN.md) : l'arme équipée s'affiche à côté du perso.
function renderEquipped(){
    const image = document.getElementById("equipped");
    const weapon = weapons.find(candidate => candidate.id === state.equipped);
    const owned = weapon !== undefined && weaponCounts(state.inventory).has(weapon.id);
    image.hidden = !owned;
    if (owned){
        image.src = assetUrl(weapon.image);
        image.alt = weapon.name;
    }
}

// Les habitudes de tous les projets, à cocher d'un geste chaque jour.
function renderToday(){
    const today = todayString(new Date());
    const rows = state.projects.flatMap(project => project.habits.map(habit =>
        habitRow(habit, today, (date, done, origin) => setHabitDay(state, project, habit, date, done, render, origin))));
    document.getElementById("today-habits").replaceChildren(...rows);
    document.getElementById("today-empty").hidden = rows.length > 0;
}

// La photo du perso vient d'IndexedDB (async) : on la charge à part, sans bloquer render().
let avatarUrl = null;

async function renderAvatar(){
    let blob;
    try {
        blob = await loadAvatar();
    }
    catch (error){
        console.warn(error); // IndexedDB indisponible : on garde l'image par défaut
    }
    if (avatarUrl !== null){
        URL.revokeObjectURL(avatarUrl); // libère l'ancienne image en mémoire
        avatarUrl = null;
    }
    if (blob){
        avatarUrl = URL.createObjectURL(blob);
    }
    document.getElementById("avatar").src = avatarUrl ?? assetUrl(DEFAULT_PICTURE);
}

//#endregion

//#region settings : nom, surnom, photo, sauvegarde

const settings = document.getElementById("settings-dialog");
const settingsForm = document.getElementById("settings-form");

document.getElementById("open-settings").addEventListener("click", openSettings);
document.getElementById("close-settings").addEventListener("click", () => settings.close());

function openSettings(){
    settingsForm.elements["name"].value = state.name;
    settingsForm.elements["nickname"].value = state.nickname;
    document.getElementById("sound-toggle").checked = state.prefs.sound;
    // Le numéro du commit installé : compare-le au dernier commit sur GitHub pour savoir si ton téléphone est à jour.
    appVersion().then(version => {
        document.getElementById("app-version").textContent = `Version ${version}`;
    });
    settings.showModal();
}

settingsForm.addEventListener("submit", () => {
    const data = new FormData(settingsForm);
    state.name = data.get("name").trim() || "Player";
    state.nickname = data.get("nickname").trim();
    save(state);
    render();
    document.getElementById("welcome").hidden = true;
    showToast("Saved ✓");
});

// Le son se règle tout de suite (pas besoin de « Save ») : c'est un réglage, pas ton profil.
document.getElementById("sound-toggle").addEventListener("change", event => {
    state.prefs.sound = event.target.checked;
    save(state);
    setSound(state.prefs.sound);
    showToast(state.prefs.sound ? "Sound on 🔊" : "Sound off 🔇");
});

document.getElementById("avatar-input").addEventListener("change", async event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (file === undefined){
        return;
    }
    try {
        await saveAvatar(file);
        await renderAvatar();
        showToast("Picture updated 📸");
    }
    catch (error){
        console.error(error);
        showToast("Couldn't save the picture 😕");
    }
});

document.getElementById("reset-avatar").addEventListener("click", async () => {
    try {
        await deleteAvatar();
        await renderAvatar();
        showToast("Default picture back");
    }
    catch (error){
        console.error(error);
    }
});

// Export : un fichier JSON avec tout le state. Sur iPhone, le menu de partage
// propose « Enregistrer dans Fichiers » ; ailleurs, on le télécharge.
document.getElementById("export-backup").addEventListener("click", async () => {
    const file = new File([JSON.stringify(state, null, 2)], `gamelife-${todayString(new Date())}.json`,
        { type: "application/json" });
    if (navigator.canShare?.({ files: [file] })){
        try {
            await navigator.share({ files: [file] });
            return;
        }
        catch (error){
            if (error.name === "AbortError"){
                return; // menu de partage fermé par l'utilisateur
            }
        }
    }
    const url = URL.createObjectURL(file);
    const link = el("a");
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// Import : on vérifie que c'est bien une sauvegarde GameLife, on la normalise
// (elle vient peut-être d'une ancienne version), puis on recharge la page.
document.getElementById("import-input").addEventListener("change", async event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (file === undefined){
        return;
    }
    let saved;
    try {
        saved = JSON.parse(await file.text());
    }
    catch {
        saved = null;
    }
    if (saved === null || typeof saved !== "object" || !Array.isArray(saved.projects)){
        showToast("That's not a GameLife backup 🤔");
        return;
    }
    if (!confirm("Replace ALL your current data with this backup?")){
        return;
    }
    save(normalizeState(saved, makeId));
    location.reload();
});

//#endregion

render();
renderAvatar();
setupApp(render);

// Premier lancement (ton ami qui installe l'app) : on demande tout de suite son nom.
if (firstLaunch){
    document.getElementById("welcome").hidden = false;
    openSettings();
    settingsForm.elements["name"].value = ""; // champ vide : il tape son nom directement
}
