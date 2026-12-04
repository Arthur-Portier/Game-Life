// Tout ce qui touche au localStorage est ici, et seulement ici.
// (Les photos et vidéos sont ailleurs : IndexedDB, dans proofs.js.)
import { parseSteps, isDateString } from "./rules.js";
import { sanitizeCard } from "./card.js";

const KEY = "Current State"; // ne pas changer : c'est sous ce nom que tes données sont déjà rangées
const PRE_V1_KEY = `${KEY} (before v1)`; // copie brute d'une sauvegarde d'avant décembre 2026

export function makeId(){
    // Pas crypto.randomUUID() : il n'existe que sur HTTPS / localhost, pas sur http://192.168…
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function hasSavedState(){
    return localStorage.getItem(KEY) !== null;
}

export function save(state){
    const text = JSON.stringify(state);
    localStorage.setItem(KEY, text);
}

export function load(){
    const saved = localStorage.getItem(KEY);
    let parsed = {};
    let readable = false;
    if (saved){
        try {
            parsed = JSON.parse(saved);
            readable = true;
        }
        catch {
            localStorage.setItem(`${KEY} (corrupted)`, saved); // copie de secours avant d'écraser
        }
    }
    if (readable){
        keepPreV1Copy(parsed, saved);
    }
    const state = normalizeState(parsed, makeId);
    // On ressauvegarde tout de suite : les ids créés par normalizeState doivent
    // rester les mêmes au prochain chargement (les preuves photo s'y rattachent).
    save(state);
    return state;
}

// Une sauvegarde sans playerId vient d'une version d'avant décembre 2026 (l'ancienne app ne
// pouvait pas exporter). Avant que normalizeState ne la convertisse, on en garde une copie brute,
// une seule fois : si la conversion oubliait quelque chose, tes données d'origine seraient toujours là.
function keepPreV1Copy(parsed, text){
    if (isObject(parsed) && typeof parsed.playerId !== "string" && localStorage.getItem(PRE_V1_KEY) === null){
        localStorage.setItem(PRE_V1_KEY, text);
    }
}

// Remet n'importe quelle sauvegarde (ancienne version de l'app, fichier importé, données
// abîmées) dans la forme actuelle de state. Pure : makeId est passé en paramètre,
// les tests peuvent donc fournir des ids prévisibles.
// On construit un objet neuf champ par champ : les vieux champs (level, xp, xpNeed…) disparaissent,
// les champs manquants (inventory avant le 24/10, habits…) prennent leur valeur par défaut.
export function normalizeState(saved, makeId){
    const source = isObject(saved) ? saved : {};
    return {
        playerId: typeof source.playerId === "string" ? source.playerId : makeId(),
        name: nonEmpty(source.name, "Player"),
        nickname: typeof source.nickname === "string" ? source.nickname.trim() : "Rookie",
        projects: list(source.projects)
            .map(project => normalizeProject(project, makeId))
            .filter(project => project !== null),
        inventory: list(source.inventory)
            .map(normalizeItem)
            .filter(item => item !== null),
        equipped: Number.isInteger(source.equipped) ? source.equipped : null,
        friends: list(source.friends)
            .map(sanitizeCard)
            .filter(card => card !== null),
        // Réglages de l'appareil. Le son est activé, sauf si tu l'as coupé (false).
        prefs: {sound: !(isObject(source.prefs) && source.prefs.sound === false)},
    };
}

// L'icône d'un projet : un emoji, court. Tout le reste → pas d'icône (l'affichage met 🎯).
export function normalizeIcon(icon){
    return typeof icon === "string" && icon.trim().length <= 8 ? icon.trim() : "";
}

function normalizeProject(project, makeId){
    if (typeof project === "string"){
        project = {title: project}; // toute première version : les projets étaient de simples textes
    }
    if (!isObject(project)){
        return null; // ex. le vieux bug `projects: [[]]`
    }
    let steps = list(project.steps)
        .map(step => typeof step === "string" ? {text: step} : step) // version du 10/10 : étapes en simple texte
        .filter(isObject)
        .map(normalizeStep)
        .filter(step => step.text !== "");
    if (!Array.isArray(project.steps) && typeof project.description === "string"){
        steps = parseSteps(project.description); // version du 15/10 : étapes rangées dans description
    }
    return {
        id: typeof project.id === "string" ? project.id : makeId(),
        title: nonEmpty(project.title, "Untitled project"),
        icon: normalizeIcon(project.icon),
        steps,
        due: isDateString(project.due) ? project.due : "",
        habits: list(project.habits).filter(isObject).map(habit => normalizeHabit(habit, makeId)),
    };
}

// doneOn (le jour où l'étape a été cochée) n'existe que sur une étape cochée : comme markStep.
function normalizeStep(step){
    const text = nonEmpty(step.text, "");
    if (step.done !== true){
        return {text, done: false};
    }
    return isDateString(step.doneOn) ? {text, done: true, doneOn: step.doneOn} : {text, done: true};
}

function normalizeHabit(habit, makeId){
    const perWeek = Number(habit.perWeek);
    return {
        id: typeof habit.id === "string" ? habit.id : makeId(),
        title: nonEmpty(habit.title, "Habit"),
        perWeek: Number.isInteger(perWeek) && perWeek >= 1 && perWeek <= 7 ? perWeek : 7,
        dates: [...new Set(list(habit.dates).filter(isDateString))].sort(),
    };
}

// Un tirage = {weaponId, date}. Tes tests utilisaient des textes ("1") : on les accepte aussi.
// On garde même les armes inconnues du catalogue : le tirage a bien coûté de la monnaie.
function normalizeItem(item){
    const weaponId = Number(isObject(item) ? item.weaponId : item);
    if (!Number.isInteger(weaponId) || weaponId < 1){
        return null;
    }
    return {weaponId, date: isObject(item) && isDateString(item.date) ? item.date : ""};
}

function isObject(value){
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function list(value){
    return Array.isArray(value) ? value : [];
}

function nonEmpty(value, fallback){
    return typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
}
