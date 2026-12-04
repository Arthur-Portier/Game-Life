import { load, save, makeId, normalizeIcon } from "./storage.js";
import { daysLeft, parseSteps, mergeSteps, projectProgress, isProjectFinished, todayString, deadlineLabel, totalXp, projectXp, habitXp, percentDone, nextSteps, lastProgress, lastStepDone, relativeDay, stepsDoneSince, weekStart } from "./rules.js";
import { renderPlayer, el, habitRow, questIcon, questOrder } from "./render.js";
import { announceXp, pickProof, setHabitDay, showToast, checkStep } from "./ui.js";
import { setSound } from "./fx.js";
import { listProofs, countProofs, deleteProof, deleteProjectProofs } from "./proofs.js";
import { setupApp } from "./pwa.js";

const state = load();
setSound(state.prefs.sound);

//#region project dialog : le même <dialog> sert à créer ET à modifier

const dialog = document.getElementById("project-dialog");
const form_project = document.getElementById("project-form");
const deleteProjectButton = document.getElementById("delete-project");
let editedProject = null; // null = on crée un projet ; sinon = le projet qu'on modifie

document.getElementById("new-project")
.addEventListener("click", () => openProjectDialog(null));
document.getElementById("cancel-project-creation")
.addEventListener("click", () => dialog.close());
// Sur iPhone, un champ date ne se vide pas facilement : ce bouton le fait.
document.getElementById("clear-due")
.addEventListener("click", () => { form_project.elements["due"].value = ""; });

function openProjectDialog(project){
    editedProject = project;
    form_project.reset();
    document.getElementById("project-dialog-title").textContent = project ? "Edit quest" : "New quest";
    deleteProjectButton.hidden = project === null;
    if (project){
        form_project.elements["title"].value = project.title;
        form_project.elements["icon"].value = questIcon(project); // coche le bouton radio de cette icône
        form_project.elements["steps"].value = project.steps.map(step => step.text).join("\n");
        form_project.elements["due"].value = project.due;
    }
    dialog.showModal();
}

// method="dialog" : le navigateur ferme la fenêtre tout seul après l'événement submit.
form_project.addEventListener("submit", () => {
    const data = new FormData(form_project);
    const title = data.get("title").trim() || "Untitled quest";
    const icon = normalizeIcon(data.get("icon") ?? "");
    const xpBefore = totalXp(state);
    if (editedProject){
        editedProject.title = title;
        editedProject.icon = icon || editedProject.icon;
        editedProject.steps = mergeSteps(editedProject.steps, data.get("steps"));
        editedProject.due = data.get("due");
    }
    else {
        state.projects.push({
            id: makeId(),
            title,
            icon,
            steps: parseSteps(data.get("steps")),
            due: data.get("due"),
            habits: [],
        });
    }
    save(state);
    render();
    announceXp(xpBefore, totalXp(state), { note: editedProject ? "Quest saved" : `Quest started ${icon || "🎯"}` });
});

deleteProjectButton.addEventListener("click", () => {
    const project = editedProject;
    const lost = projectXp(project);
    const warning = lost > 0 ? `\nYou will lose ${lost} XP.` : "";
    if (!confirm(`Delete "${project.title}"?${warning}`)){
        return;
    }
    const xpBefore = totalXp(state);
    state.projects = state.projects.filter(other => other !== project);
    save(state);
    dialog.close();
    render();
    announceXp(xpBefore, totalXp(state), { note: "Quest deleted" });
    deleteProjectProofs(project.id).catch(error => console.warn(error)); // ses photos aussi
});

//#endregion

//#region habit dialog

const habitDialog = document.getElementById("habit-dialog");
const habitForm = document.getElementById("habit-form");
const deleteHabitButton = document.getElementById("delete-habit");
let habitProject = null; // le projet auquel appartient l'habitude
let editedHabit = null;  // null = nouvelle habitude

document.getElementById("cancel-habit").addEventListener("click", () => habitDialog.close());

function openHabitDialog(project, habit){
    habitProject = project;
    editedHabit = habit;
    habitForm.reset();
    document.getElementById("habit-dialog-title").textContent = habit ? "Edit habit" : `New habit · ${project.title}`;
    deleteHabitButton.hidden = habit === null;
    if (habit){
        habitForm.elements["title"].value = habit.title;
        habitForm.elements["perWeek"].value = String(habit.perWeek);
    }
    habitDialog.showModal();
}

habitForm.addEventListener("submit", () => {
    const data = new FormData(habitForm);
    const title = data.get("title").trim() || "Habit";
    const perWeek = Number(data.get("perWeek"));
    const xpBefore = totalXp(state);
    if (editedHabit){
        editedHabit.title = title;
        editedHabit.perWeek = perWeek; // peut changer l'XP : les semaines passées sont recalculées
    }
    else {
        habitProject.habits.push({ id: makeId(), title, perWeek, dates: [] });
    }
    save(state);
    render();
    announceXp(xpBefore, totalXp(state), { note: editedHabit ? "Habit saved" : "Habit added: check it every day ✅" });
});

deleteHabitButton.addEventListener("click", () => {
    const project = habitProject;
    const habit = editedHabit;
    const lost = habitXp(habit);
    const warning = lost > 0 ? `\nYou will lose ${lost} XP.` : "";
    if (!confirm(`Delete the habit "${habit.title}"?${warning}`)){
        return;
    }
    const xpBefore = totalXp(state);
    project.habits = project.habits.filter(other => other !== habit);
    save(state);
    habitDialog.close();
    render();
    announceXp(xpBefore, totalXp(state), { note: "Habit deleted" });
});

//#endregion

//#region render

// Quêtes dont la liste complète des étapes est dépliée. C'est de l'affichage, pas des données :
// pas dans state, pas sauvegardé. Sans ça, chaque render() (qui recrée les cartes) replierait tout.
const openSteps = new Set();

// Texte en cours de saisie dans chaque champ « Add a step… » (id de quête → texte), et la quête dont
// le champ doit garder le clavier ouvert après un ajout. Même raison : render() recrée les champs.
const stepDrafts = new Map();
let keepFocusOn = null;

const ordered = questOrder();

function render(){
    renderPlayer(state);
    renderProjects();
}

function renderProjects(){
    const today = todayString(new Date());
    // filter() renvoie un nouveau tableau : sort() ne change donc pas l'ordre de state.projects
    const active = ordered(state.projects.filter(project => !isProjectFinished(project)));
    const finished = state.projects.filter(isProjectFinished);
    document.getElementById("projects-steps").replaceChildren(...active.map(project => projectCard(project, today)));
    document.getElementById("completed-projects").replaceChildren(...finished.map(project => projectCard(project, today)));
    document.getElementById("completed-count").textContent = finished.length;
    document.getElementById("completed-section").hidden = finished.length === 0;
    document.getElementById("no-projects").hidden = state.projects.length > 0;
    if (keepFocusOn !== null){
        // Toujours dans le geste « Add » : l'iPhone garde donc le clavier ouvert pour l'étape suivante.
        document.querySelector(`#p-${keepFocusOn} .add-step input`)?.focus({ preventScroll: true });
        keepFocusOn = null;
    }
    refreshProofCounts();
}

function projectCard(project, today){
    const card = el("li", "card quest-card");
    card.id = `p-${project.id}`; // l'accueil fait un lien vers html/projects.html#p-<id>

    const head = el("div", "card-head");
    const edit = el("button", "icon-button", "✏️");
    edit.type = "button";
    edit.setAttribute("aria-label", `Edit ${project.title}`);
    edit.addEventListener("click", () => openProjectDialog(project));
    const titles = el("div", "card-titles");
    titles.append(el("h3", "card-title", project.title), questMeta(project, today));
    head.append(el("span", "quest-icon big", questIcon(project)), titles, edit);
    card.append(head);

    const { done, total } = projectProgress(project);
    if (total > 0){
        const percent = Math.floor(percentDone(done, total));
        const progress = el("div", "progress-line");
        const bar = el("div", "mini-bar");
        const fill = el("div", "mini-fill");
        fill.style.width = `${percent}%`;
        bar.append(fill);
        progress.append(bar, el("span", "progress-count", `${done}/${total} · ${percent}%`));
        card.append(progress);
    }

    // La prochaine étape, en grand : c'est celle que tu vas faire ce soir.
    const [next] = nextSteps(project, 1);
    if (next){
        const box = el("div", "next-step");
        const list = el("ul", "checklist");
        list.append(stepItem(project, next, today));
        box.append(el("p", "next-label", "Next step"), list);
        card.append(box);
    }

    // Toutes les étapes, repliées par défaut : un jeu peut en avoir 40.
    const all = el("details", "all-steps");
    all.open = openSteps.has(project.id) || total === 0;
    all.addEventListener("toggle", () => {
        if (all.open){
            openSteps.add(project.id);
        }
        else {
            openSteps.delete(project.id);
        }
    });
    all.append(el("summary", "", total > 0 ? `All steps (${total})` : "Steps"));
    if (total > 0){
        const list = el("ul", "checklist steps");
        for (const step of project.steps){
            list.append(stepItem(project, step, today));
        }
        all.append(list);
    }
    all.append(addStepForm(project));
    card.append(all);

    if (project.habits.length > 0){
        const habits = el("ul", "checklist habit-list");
        for (const habit of project.habits){
            const row = habitRow(habit, today,
                (date, isDone, origin) => setHabitDay(state, project, habit, date, isDone, render, origin), true);
            const editHabit = el("button", "icon-button small", "✏️");
            editHabit.type = "button";
            editHabit.setAttribute("aria-label", `Edit ${habit.title}`);
            editHabit.addEventListener("click", () => openHabitDialog(project, habit));
            row.querySelector("label").after(editHabit); // sur la 1re ligne, avant les pastilles
            habits.append(row);
        }
        card.append(el("h4", "card-subtitle", "Habits"), habits);
    }

    const actions = el("div", "card-actions");
    actions.append(
        chip("+ Habit", () => openHabitDialog(project, null)),
        chip("📷 Add proof", () => pickProof({ projectId: project.id, label: project.title, onSaved: render })),
    );
    const proofs = chip("🖼 Proofs", () => openGallery(project));
    proofs.dataset.proofsFor = project.id; // repéré par refreshProofCounts
    actions.append(proofs);
    card.append(actions);
    return card;
}

// Sous le titre : la deadline s'il y en a une, sinon quand la quête a avancé pour la dernière fois.
// Sans deadline, c'est ce qui compte : « tu y as joué hier », « +3 étapes cette semaine ».
function questMeta(project, today){
    const meta = el("p", "card-meta");
    if (project.due){
        const days = daysLeft(project.due, today);
        const deadline = el("span", "pill", deadlineLabel(days));
        if (days < 0){
            deadline.classList.add("late-projects");
        }
        if (days === 0){
            deadline.classList.add("d-day");
        }
        meta.append(deadline);
    }
    const last = lastProgress(project);
    if (isProjectFinished(project)){
        const completed = lastStepDone(project);
        meta.append(el("span", "pill done", completed ? `Completed ${relativeDay(completed, today)}` : "Completed"));
    }
    else if (last){
        meta.append(el("span", "", `Last progress ${relativeDay(last, today)}`));
    }
    else if (projectProgress(project).done === 0 && project.steps.length > 0){
        meta.append(el("span", "", "Not started yet"));
    }
    // (étapes cochées avant décembre 2026 : pas de date connue, on n'affiche rien plutôt que d'inventer)
    const thisWeek = stepsDoneSince(project, weekStart(today));
    if (thisWeek > 0 && !isProjectFinished(project)){
        meta.append(el("span", "pill gain", `+${thisWeek} this week`));
    }
    return meta;
}

function stepItem(project, step, today){
    const item = el("li", "step");
    const label = el("label");
    const checkbox = el("input", "rune");
    checkbox.type = "checkbox";
    checkbox.checked = step.done;
    // La fonction fléchée « se souvient » de step (closure) : c'est bien CETTE étape qu'on modifie.
    // checkStep (ui.js) : markStep → save → render, effets, Undo, protection contre le double toucher.
    checkbox.addEventListener("change", () => {
        const applied = checkStep(state, project, step, checkbox.checked, render, checkbox.getBoundingClientRect());
        if (!applied){
            checkbox.checked = step.done; // toucher ignoré : la case revient à ce qui est enregistré
        }
    });
    label.append(checkbox, el("span", "step-text", step.text));
    if (step.done && step.doneOn){
        label.append(el("span", "step-date", relativeDay(step.doneOn, today)));
    }
    item.append(label);
    return item;
}

// Ajouter UNE étape sans retaper toute la liste (tu viens de débloquer une quête que tu n'avais pas notée).
function addStepForm(project){
    const form = el("form", "add-step");
    const input = el("input");
    input.name = "step";
    input.required = true;
    input.maxLength = 120;
    input.placeholder = "Add a step…";
    input.value = stepDrafts.get(project.id) ?? "";
    input.enterKeyHint = "enter"; // le clavier reste ouvert : on peut en ajouter plusieurs d'affilée
    input.addEventListener("input", () => {
        if (input.value === ""){
            stepDrafts.delete(project.id);
        }
        else {
            stepDrafts.set(project.id, input.value);
        }
    });
    input.setAttribute("aria-label", `New step for ${project.title}`);
    const button = el("button", "chip", "Add");
    button.type = "submit";
    form.append(input, button);
    form.addEventListener("submit", event => {
        event.preventDefault(); // pas de rechargement de la page
        const text = input.value.trim();
        if (text === ""){
            return;
        }
        project.steps.push({ text, done: false });
        openSteps.add(project.id);
        stepDrafts.delete(project.id);
        keepFocusOn = project.id;
        save(state);
        render();
        showToast("Step added ✓");
    });
    return form;
}

function chip(text, onClick){
    const button = el("button", "chip", text);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
}

// Le nombre de preuves vient d'IndexedDB (async) : on complète les boutons après coup.
async function refreshProofCounts(){
    try {
        const counts = await countProofs(state.projects.map(project => project.id));
        for (const button of document.querySelectorAll("[data-proofs-for]")){
            button.textContent = `🖼 Proofs (${counts.get(button.dataset.proofsFor) ?? 0})`;
        }
    }
    catch (error){
        console.warn(error);
    }
}

// Arrivée depuis l'accueil (html/projects.html#p-<id>) : on montre cette quête, liste dépliée.
function revealFromHash(){
    const match = location.hash.match(/^#p-([\w-]+)$/);
    if (match === null || !state.projects.some(project => project.id === match[1])){
        return;
    }
    openSteps.add(match[1]);
    render();
    const card = document.getElementById(`p-${match[1]}`);
    card.scrollIntoView({ block: "start" });
    card.classList.add("highlight");
}

//#endregion

//#region galerie des preuves

const gallery = document.getElementById("gallery-dialog");
const galleryList = document.getElementById("gallery-list");
let galleryUrls = []; // adresses blob: créées pour afficher les fichiers, à libérer ensuite

document.getElementById("close-gallery").addEventListener("click", () => gallery.close());
gallery.addEventListener("close", releaseGalleryUrls);

async function openGallery(project){
    document.getElementById("gallery-title").textContent = `Proofs · ${project.title}`;
    galleryList.replaceChildren();
    document.getElementById("gallery-empty").hidden = true;
    gallery.showModal();
    await renderGallery(project);
}

async function renderGallery(project){
    let proofs = [];
    try {
        proofs = await listProofs(project.id);
    }
    catch (error){
        console.warn(error);
    }
    releaseGalleryUrls();
    galleryList.replaceChildren(...proofs.map(proof => proofItem(project, proof)));
    document.getElementById("gallery-empty").hidden = proofs.length > 0;
}

function proofItem(project, proof){
    const item = el("li", "proof");
    const url = URL.createObjectURL(proof.blob);
    galleryUrls.push(url);
    let media;
    if (proof.type.startsWith("video/")){
        media = el("video");
        media.controls = true;
        media.setAttribute("playsinline", ""); // iPhone : lit la vidéo dans la page, pas en plein écran forcé
        media.preload = "metadata";
        media.src = `${url}#t=0.1`; // astuce iPhone : affiche la 1re image au lieu d'un carré noir
    }
    else {
        media = el("img");
        media.alt = proof.label;
        media.src = url;
    }
    const caption = el("div", "proof-caption");
    const remove = el("button", "chip danger", "Delete");
    remove.type = "button";
    remove.addEventListener("click", async () => {
        if (!confirm("Delete this proof?")){
            return;
        }
        await deleteProof(proof.id);
        await renderGallery(project);
        refreshProofCounts();
    });
    caption.append(el("span", "", `${proof.date} · ${proof.label}`), remove);
    item.append(media, caption);
    return item;
}

function releaseGalleryUrls(){
    for (const url of galleryUrls){
        URL.revokeObjectURL(url);
    }
    galleryUrls = [];
}

//#endregion

render();
revealFromHash();
setupApp(render);
