// Règles du jeu : que des fonctions PURES.
// Pas de DOM, pas de localStorage, pas de Math.random() ni de new Date() cachés dedans :
// tout ce qui change d'un appel à l'autre (le tirage, la date du jour…) arrive en paramètre.
// Même entrée → même sortie, donc tout ce fichier se teste avec `npm test`.

//#region project

export function percentDone(current, target)
{
    return (current / target) * 100;
}

export function parseSteps(text){
    return text
    .split("\n")
    .map(str => str.trim())
    .filter(str => str !== "")
    .map(str => ({text: str, done: false}));
}

// Modifier un projet = retaper ses étapes dans le textarea.
// Une étape dont le texte n'a pas bougé garde sa coche (donc son XP) ;
// une étape nouvelle ou renommée repart non cochée.
export function mergeSteps(oldSteps, text){
    const remaining = [...oldSteps];
    return parseSteps(text).map(step => {
        const index = remaining.findIndex(old => old.text === step.text);
        if (index === -1){
            return step;
        }
        // splice la retire : deux lignes identiques ne réutilisent pas la même ancienne étape
        const [old] = remaining.splice(index, 1);
        return old.done && old.doneOn ? {text: step.text, done: true, doneOn: old.doneOn} : {text: step.text, done: old.done};
    });
}

export function projectProgress(project){
    const steps_progress = project.steps.filter(step => step.done);
    return { done: steps_progress.length, total: project.steps.length };
}

export function isProjectComplete(project){
    return projectProgress(project).done === projectProgress(project).total;
}

// « Terminé » pour l'affichage = au moins une étape, et toutes cochées.
// (Un projet sans étape, fait que d'habitudes, n'est jamais « terminé » : il reste dans la liste.)
export function isProjectFinished(project){
    return project.steps.length > 0 && isProjectComplete(project);
}

//#endregion

//#region quêtes : suivre sa progression, avec ou sans deadline

// Cocher / décocher une étape, en notant le jour où elle a été cochée (doneOn).
// Renvoie une NOUVELLE étape : doneOn n'existe que sur une étape cochée.
// Ce jour sert au « dernière progression » des quêtes sans deadline (un jeu, un livre…).
export function markStep(step, done, today){
    return done ? {text: step.text, done: true, doneOn: today} : {text: step.text, done: false};
}

// Les n prochaines étapes à faire, dans l'ordre où tu les as écrites.
export function nextSteps(project, n){
    return project.steps.filter(step => !step.done).slice(0, n);
}

// Dernier jour où le projet a avancé (étape cochée ou jour d'habitude), "" si jamais.
// "AAAA-MM-JJ" se trie comme du texte : le plus grand est le plus récent.
export function lastProgress(project){
    const dates = [
        ...project.steps.map(step => step.doneOn),
        ...(project.habits ?? []).flatMap(habit => habit.dates),
    ].filter(isDateString);
    return dates.length === 0 ? "" : dates.sort().at(-1);
}

// Étapes cochées depuis `from` (inclus) : « +3 cette semaine ».
export function stepsDoneSince(project, from){
    return project.steps.filter(step => step.done && isDateString(step.doneOn) && step.doneOn >= from).length;
}

// "today", "yesterday", "3 days ago", "2 weeks ago", "4 months ago".
export function relativeDay(date, today){
    const days = daysLeft(today, date); // today - date, en jours
    if (days <= 0){
        return "today";
    }
    if (days === 1){
        return "yesterday";
    }
    if (days < 14){
        return `${days} days ago`;
    }
    if (days < 60){
        return `${Math.floor(days / 7)} weeks ago`;
    }
    return `${Math.floor(days / 30)} months ago`;
}

// Jour où la dernière étape a été cochée ("" si aucune date connue) : « Completed 3 days ago ».
// Contrairement à lastProgress, les habitudes ne comptent pas : cocher « Gym » ne « termine » pas une quête finie.
export function lastStepDone(project){
    const dates = project.steps.filter(step => step.done).map(step => step.doneOn).filter(isDateString);
    return dates.length === 0 ? "" : dates.sort().at(-1);
}

// Range les quêtes dans un ordre déjà décidé (une liste d'ids). Les inconnues (une quête qu'on vient
// de créer) passent devant, dans leur ordre d'origine. Sert à NE PAS retrier la liste pendant que tu
// coches : sinon la quête que tu viens d'avancer remonterait en haut, et ton doigt tomberait sur une autre.
export function orderByIds(projects, ids){
    const rank = project => {
        const index = ids.indexOf(project.id);
        return index === -1 ? -1 : index;
    };
    return [...projects].sort((a, b) => rank(a) - rank(b));
}

// Ordre de la liste des quêtes :
// 1. celles qui ont une deadline, la plus proche d'abord (elles pressent) ;
// 2. puis celles sans deadline, la plus récemment avancée d'abord : le jeu auquel tu joues
//    en ce moment remonte tout seul en haut, celui que tu as mis en pause descend.
// sort() est stable : à égalité, l'ordre de création est gardé.
export function compareQuests(a, b){
    if (a.due !== "" && b.due !== ""){
        return a.due.localeCompare(b.due);
    }
    if (a.due !== "" || b.due !== ""){
        return a.due !== "" ? -1 : 1;
    }
    return lastProgress(b).localeCompare(lastProgress(a));
}

//#endregion

//#region level

const STEP_XP = 50;
export const HABIT_DAY_XP = 10;     // chaque jour coché d'une habitude
export const STREAK_WEEK_XP = 150;  // DESIGN.md : « every streak week is 150 xp »

export function habitXp(habit){
    return habit.dates.length * HABIT_DAY_XP + successfulWeeks(habit) * STREAK_WEEK_XP;
}

// `?? []` : les projets de tes tests (et les vieilles sauvegardes) n'ont pas de champ habits.
export function projectXp(project){
    const stepsXp = projectProgress(project).done * STEP_XP;
    const habitsXp = (project.habits ?? []).reduce((sum, habit) => sum + habitXp(habit), 0);
    return stepsXp + habitsXp;
}

export function totalXp(state){
    const initialValue = 0;
    return state.projects.reduce((accumulator, currentValue) =>
        accumulator + projectXp(currentValue), initialValue);
}

function xpToNextLevel(level){
    return (level * 100);
}

export function levelFromXp(total){
    let level = 1;
    while(total >= xpToNextLevel(level)){
        total -= xpToNextLevel(level);
        level++;
    }
    return {level, xp: total, need: xpToNextLevel(level)};
}

//#endregion

//#region date

const MS_DAY = 86400000;

export function daysLeft(due, today){
    const ms = new Date(due) - new Date(today);
    return Math.round(ms / MS_DAY);
}

export function todayString(date){
    const month = (date.getMonth() + 1).toString();
    const day = date.getDate().toString();
    return `${date.getFullYear()}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export function isDateString(value){
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// new Date("AAAA-MM-JJ") = minuit UTC. On reste en UTC du début à la fin
// (getUTCDay, setUTCDate, toISOString) : un changement d'heure ne peut jamais décaler le jour.
export function addDays(date, days){
    const d = new Date(date);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

// 0 = lundi … 6 = dimanche (getUTCDay commence le dimanche à 0, d'où le +6 modulo 7).
export function dayOfWeek(date){
    return (new Date(date).getUTCDay() + 6) % 7;
}

// Lundi de la semaine de `date` (semaine à la française : lundi → dimanche).
export function weekStart(date){
    return addDays(date, -dayOfWeek(date));
}

// Les n derniers jours, du plus ancien à aujourd'hui inclus.
export function lastDays(today, n){
    const days = [];
    for (let i = n - 1; i >= 0; i--){
        days.push(addDays(today, -i));
    }
    return days;
}

export function deadlineLabel(days){
    let res = `J-${days}`;
    if (days === -1){
        res = `${-days} day late`;
    }
    else if (days < -1){
        res = `${-days} days late`;
    }
    return res;
}

//#endregion

//#region habits
// Une habitude ne stocke que les jours où elle a été faite : dates = ["2026-12-01", …].
// Semaine en cours, série et XP sont recalculées à partir de là, comme l'XP des étapes :
// une seule source de vérité, et décocher retire bien l'XP (pas de triche possible).

// Renvoie un NOUVEAU tableau trié, sans doublon, avec ou sans `date`.
export function setDateDone(dates, date, done){
    const others = dates.filter(d => d !== date);
    return done ? [...others, date].sort() : others;
}

function countByWeek(dates){
    const counts = new Map(); // lundi de la semaine → nombre de jours faits
    for (const date of dates){
        const week = weekStart(date);
        counts.set(week, (counts.get(week) ?? 0) + 1);
    }
    return counts;
}

export function habitWeekCount(habit, today){
    return countByWeek(habit.dates).get(weekStart(today)) ?? 0;
}

// Semaine réussie = objectif atteint (perWeek jours dans la semaine).
// C'est la réponse au « je ne sais pas quand j'aurai besoin de repos » de DESIGN.md :
// avec 5 par semaine, tu places tes 2 jours de repos où tu veux sans casser ta série.
export function successfulWeeks(habit){
    let count = 0;
    for (const done of countByWeek(habit.dates).values()){
        if (done >= habit.perWeek){
            count++;
        }
    }
    return count;
}

// Série = nombre de semaines réussies d'affilée.
// La semaine en cours ne casse pas la série tant qu'elle n'est pas finie :
// elle ne compte que si son objectif est déjà atteint.
export function habitStreak(habit, today){
    if (habit.perWeek < 1){
        return 0; // garde-fou : avec 0, toutes les semaines seraient réussies → boucle infinie
    }
    const counts = countByWeek(habit.dates);
    const reached = week => (counts.get(week) ?? 0) >= habit.perWeek;
    let week = weekStart(today);
    let streak = reached(week) ? 1 : 0;
    week = addDays(week, -7);
    while (reached(week)){
        streak++;
        week = addDays(week, -7);
    }
    return streak;
}

//#endregion

//#region inventory functions

const CURRENCY_BY_LVL = 10;
export const CURRENCY_PULL = 10;
const THREE_STARS_RATE = .6;
const FOUR_STARS_RATE = .9;

export function currencyEarned(level){
    return level * CURRENCY_BY_LVL;
}

export function currencySpent(inventory){
    return inventory.length * CURRENCY_PULL;
}

export function currencyBalance(state){
    return currencyEarned(levelFromXp(totalXp(state)).level)
    - currencySpent(state.inventory);
}

export function canPull(state){
    return currencyBalance(state) >= CURRENCY_PULL;
}

// Niveau à atteindre pour pouvoir refaire un tirage.
export function nextPullLevel(inventory){
    return Math.ceil((currencySpent(inventory) + CURRENCY_PULL) / CURRENCY_BY_LVL);
}

// zero_to_one_nb vient de Math.random() : dans [0 ; 1[. Intervalles fermés à droite :
// [0 ; 0.6] → 3★ (60 %), ]0.6 ; 0.9] → 4★ (30 %), au-delà → 5★ (10 %).
// Le dernier cas est un simple return : plus aucun nombre ne peut tomber sur undefined.
export function rollRarity(zero_to_one_nb){
    if (zero_to_one_nb <= THREE_STARS_RATE){
        return 3;
    }
    else if (zero_to_one_nb <= FOUR_STARS_RATE){
        return 4;
    }
    return 5;
}

// Même convention : avec n armes de cette rareté, l'arme i couvre ]i/n ; (i+1)/n].
// D'où ceil(roll × n) - 1, et max(0, …) pour que roll = 0 donne la première arme.
export function pickWeapon(catalog, rarity, zero_to_one_nb){
    const pool = catalog.filter(weapon => weapon.rarity === rarity);
    if (pool.length === 0){
        return null;
    }
    const index = Math.max(0, Math.ceil(zero_to_one_nb * pool.length) - 1);
    return pool[index];
}

// inventory = un objet par tirage ({weaponId, date}) → combien de fois on a chaque arme.
export function weaponCounts(inventory){
    const counts = new Map();
    for (const item of inventory){
        counts.set(item.weaponId, (counts.get(item.weaponId) ?? 0) + 1);
    }
    return counts;
}

//#endregion inventory functions
