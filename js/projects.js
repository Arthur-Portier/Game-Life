import { load, save, makeId } from "./storage.js";
import { daysLeft, parseSteps, mergeSteps, projectProgress, isProjectComplete, todayString, deadlineLabel, totalXp, projectXp, habitXp, percentDone } from "./rules.js";
import { renderPlayer, el, habitRow } from "./render.js";
import { announceXp, pickProof, proofAction, setHabitDay } from "./ui.js";
import { listProofs, countProofs, deleteProof, deleteProjectProofs } from "./proofs.js";
import { setupApp } from "./pwa.js";

const state = load();

//#region project dialog : le même <dialog> sert à créer ET à modifier

const dialog = document.getElementById("project-dialog");
const form_project = document.getElementById("project-form");
const deleteProjectButton = document.getElementById("delete-project");
let editedProject = null; // null = on crée un projet ; sinon = le projet qu'on modifie

document.getElementById("new-project")
.addEventListener("click", () => openProjectDialog(null));
document.getElementById("cancel-project-creation")
.addEventListener("click", () => dialog.close());

function openProjectDialog(project){
    editedProject = project;
    form_project.reset();
    document.getElementById("project-dialog-title").textContent = project ? "Edit project" : "New project";
    deleteProjectButton.hidden = project === null;
    if (project){
        form_project.elements["title"].value = project.title;
        form_project.elements["steps"].value = project.steps.map(step => step.text).join("\n");
        form_project.elements["due"].value = project.due;
    }
    dialog.showModal();
}

// method="dialog" : le navigateur ferme la fenêtre tout seul après l'événement submit.
form_project.addEventListener("submit", () => {
    const data = new FormData(form_project);
    const title = data.get("title").trim() || "Untitled project";
    const xpBefore = totalXp(state);
    if (editedProject){
        editedProject.title = title;
        editedProject.steps = mergeSteps(editedProject.steps, data.get("steps"));
        editedProject.due = data.get("due");
    }
    else {
        state.projects.push({
            id: makeId(),
            title,
            steps: parseSteps(data.get("steps")),
            due: data.get("due"),
            habits: [],
        });
    }
    save(state);
    render();
    announceXp(xpBefore, totalXp(state), { note: editedProject ? "Project saved" : "Project created 🎯" });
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
    announceXp(xpBefore, totalXp(state), { note: "Project deleted" });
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

function render(){
    renderPlayer(state);
    renderProjects();
}

// Projet « terminé » = au moins une étape, et toutes cochées. Il part dans « Completed »
// (on ne le supprime pas : son XP compte toujours). Un projet sans étape (que des habitudes)
// reste dans la liste, même si isProjectComplete le considère complet.
function isFinished(project){
    return project.steps.length > 0 && isProjectComplete(project);
}

// Deadline la plus proche en premier ; "AAAA-MM-JJ" se compare comme du texte.
// Les projets sans deadline vont à la fin.
function byDeadline(a, b){
    return (a.due || "9999-12-31").localeCompare(b.due || "9999-12-31");
}

function renderProjects(){
    const today = todayString(new Date());
    // filter() renvoie un nouveau tableau : sort() ne change donc pas l'ordre de state.projects
    const active = state.projects.filter(project => !isFinished(project)).sort(byDeadline);
    const finished = state.projects.filter(isFinished);
    document.getElementById("projects-steps").replaceChildren(...active.map(project => projectCard(project, today)));
    document.getElementById("completed-projects").replaceChildren(...finished.map(project => projectCard(project, today)));
    document.getElementById("completed-count").textContent = finished.length;
    document.getElementById("completed-section").hidden = finished.length === 0;
    document.getElementById("no-projects").hidden = state.projects.length > 0;
    refreshProofCounts();
}

function projectCard(project, today){
    const card = el("li", "card");

    const head = el("div", "card-head");
    const edit = el("button", "icon-button", "✏️");
    edit.type = "button";
    edit.setAttribute("aria-label", `Edit ${project.title}`);
    edit.addEventListener("click", () => openProjectDialog(project));
    head.append(el("h3", "card-title", project.title), edit);
    card.append(head);

    const { done, total } = projectProgress(project);
    const meta = el("p", "card-meta");
    if (project.due){
        const days = daysLeft(project.due, today);
        const deadline = el("span", "", deadlineLabel(days));
        if (days < 0){
            deadline.classList.add("late-projects");
        }
        if (days === 0){
            deadline.classList.add("d-day");
        }
        meta.append(deadline);
    }
    else {
        meta.append(el("span", "", "No deadline"));
    }
    if (total > 0){
        meta.append(el("span", "", `${done}/${total} steps`));
    }
    card.append(meta);

    if (total > 0){
        const bar = el("div", "mini-bar");
        const fill = el("div");
        fill.style.width = `${percentDone(done, total)}%`;
        bar.append(fill);
        const steps = el("ul", "checklist");
        for (const step of project.steps){
            steps.append(stepItem(project, step));
        }
        card.append(bar, steps);
    }

    if (project.habits.length > 0){
        const habits = el("ul", "checklist");
        for (const habit of project.habits){
            const row = habitRow(habit, today,
                (date, isDone) => setHabitDay(state, project, habit, date, isDone, render), true);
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

function stepItem(project, step){
    const item = el("li", "step");
    const label = el("label");
    const checkbox = el("input");
    checkbox.type = "checkbox";
    checkbox.checked = step.done;
    // La fonction fléchée « se souvient » de step (closure) : c'est bien CETTE étape qu'on modifie.
    checkbox.addEventListener("change", () => {
        const xpBefore = totalXp(state);
        const wasFinished = isFinished(project);
        step.done = checkbox.checked;
        save(state);
        render();
        announceXp(xpBefore, totalXp(state), {
            note: !wasFinished && isFinished(project) ? "Project complete! 🏆" : "",
            action: step.done ? proofAction(project.id, step.text, render) : null,
        });
    });
    label.append(checkbox, el("span", "", step.text));
    item.append(label);
    return item;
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
setupApp(render);
