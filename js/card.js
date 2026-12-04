// Carte de joueur à partager avec un ami (page Friends). Fonctions pures, testées.
// Pas de serveur : la carte est un texte « GL1.… » qu'on s'envoie par message,
// et que l'ami colle dans son appli. GL1 = « GameLife, version 1 du format ».
import { totalXp, levelFromXp, projectProgress, habitStreak, habitWeekCount, isDateString } from "./rules.js";

const PREFIX = "GL1.";

// Ce que ton ami voit de toi : un résumé, pas tout ton state (pas de photos, pas d'historique).
export function makeCard(state, today){
    const xp = totalXp(state);
    return {
        id: state.playerId,
        name: state.name,
        nickname: state.nickname,
        level: levelFromXp(xp).level,
        xp,
        date: today,
        projects: state.projects.map(project => ({
            title: project.title,
            icon: project.icon ?? "",
            ...projectProgress(project), // ajoute done et total
            due: project.due,
        })),
        habits: state.projects.flatMap(project => project.habits.map(habit => ({
            title: habit.title,
            perWeek: habit.perWeek,
            week: habitWeekCount(habit, today),
            streak: habitStreak(habit, today),
        }))),
        weapons: [...new Set(state.inventory.map(item => item.weaponId))], // Set = sans doublon
        equipped: state.equipped,
    };
}

export function encodeCard(card){
    return PREFIX + toBase64(JSON.stringify(card));
}

// Le texte collé peut contenir des espaces, des retours à la ligne ou du texte autour
// (selon l'appli de messagerie) : on enlève les blancs et on cherche « GL1. » + du base64.
export function decodeCard(text){
    const match = String(text).replace(/\s+/g, "").match(/GL1\.([A-Za-z0-9+/]+=*)/);
    if (match === null){
        return null;
    }
    try {
        return sanitizeCard(JSON.parse(fromBase64(match[1])));
    }
    catch {
        return null; // base64 ou JSON invalide
    }
}

// Une carte vient de quelqu'un d'autre : on ne garde que les champs attendus, avec le bon type.
// (Et on l'affiche toujours avec textContent, jamais innerHTML : un titre de projet
// comme "<img onerror=…>" reste du texte, il ne peut pas injecter de HTML dans ta page.)
export function sanitizeCard(card){
    if (typeof card !== "object" || card === null
        || typeof card.id !== "string" || typeof card.name !== "string"){
        return null;
    }
    return {
        id: card.id,
        name: card.name,
        nickname: text(card.nickname),
        level: Number.isInteger(card.level) && card.level >= 1 ? card.level : 1,
        xp: count(card.xp),
        date: isDateString(card.date) ? card.date : "",
        projects: objects(card.projects).map(project => ({
            title: text(project.title),
            icon: [...text(project.icon)].slice(0, 4).join(""), // un emoji, pas un roman ([...] : ne coupe pas un emoji en deux)
            done: count(project.done),
            total: count(project.total),
            due: isDateString(project.due) ? project.due : "",
        })),
        habits: objects(card.habits).map(habit => ({
            title: text(habit.title),
            perWeek: count(habit.perWeek),
            week: count(habit.week),
            streak: count(habit.streak),
        })),
        weapons: Array.isArray(card.weapons) ? card.weapons.filter(id => Number.isInteger(id)) : [],
        equipped: Number.isInteger(card.equipped) ? card.equipped : null,
    };
}

// Ajoute l'ami, ou remplace sa carte (même id) à la même place s'il est déjà dans la liste.
export function upsertFriend(friends, card){
    const index = friends.findIndex(friend => friend.id === card.id);
    if (index === -1){
        return [...friends, card];
    }
    return friends.map((friend, i) => i === index ? card : friend);
}

function text(value){
    return typeof value === "string" ? value : "";
}

function count(value){
    return Number.isInteger(value) && value >= 0 ? value : 0;
}

function objects(value){
    return Array.isArray(value) ? value.filter(item => typeof item === "object" && item !== null) : [];
}

// btoa() n'accepte que des caractères sur 1 octet : « é » passe, mais pas « 💪 ».
// On transforme d'abord le texte en octets UTF-8 (TextEncoder), puis ces octets en base64.
function toBase64(string){
    let binary = "";
    for (const byte of new TextEncoder().encode(string)){
        binary += String.fromCharCode(byte);
    }
    return btoa(binary);
}

function fromBase64(base64){
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}
