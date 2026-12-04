import { test } from "node:test";
import assert from "node:assert/strict";
import { currencyBalance, currencyEarned, currencySpent, canPull, nextPullLevel, parseSteps, mergeSteps, projectProgress, isProjectComplete, levelFromXp, totalXp, projectXp, daysLeft, todayString, deadlineLabel, isDateString, addDays, dayOfWeek, weekStart, lastDays, setDateDone, habitWeekCount, successfulWeeks, habitStreak, habitXp, rollRarity, pickWeapon, weaponCounts } from "../js/rules.js";

const project1 = {title : "Gym",
    steps : [{text: "Bench 100 kg", done: true}, {text: "Squat 120 kg", done: true}, {text: "Deadlift 150 kg"
    , done : true}],
    due: "2026-12-31"};

const project2 = {title : "Gym",
    steps : [{text: "Bench 100 kg", done: true}, {text: "Squat 120 kg", done: false}, {text: "Deadlift 150 kg"
    , done : false}],
    due: "2026-12-31"};

const project3 = {title : "Gym",
    steps : [],
    due: "2026-12-31"};

const project4 = {title : "Gym",
    steps : [{text: "Bench 100 kg", done: true}, {text: "Squat 120 kg", done: false}, {text: "Deadlift 150 kg"
    , done : true}],
    due: "2026-12-31"};

const state1 = {
    player : "Arthurooo",
    nickname : "loser",
    projects : [project1],
    inventory: [],
};
const state2 = {
    player : "Arthurooo",
    nickname : "loser",
    projects : [project1],
    inventory: ["1"],
};
const state3 = {
    player : "Arthurooo",
    nickname : "loser",
    projects : [project1, project2, project3],
    inventory: ["1", "1", "3"],
};
const state4 = {
    player : "Arthurooo",
    nickname : "loser",
    projects : [project1, project2, project3, project4],
    inventory: ["1", "1", "3"],
};

// Rappel du calendrier : le lundi 30/11/2026 commence la semaine du vendredi 04/12/2026.
const gym = {
    id: "h1",
    title: "Gym",
    perWeek: 3,
    dates: [
        "2026-11-16", "2026-11-18", "2026-11-20",               // semaine du 16/11 : 3/3 réussie
        "2026-11-23", "2026-11-25", "2026-11-27", "2026-11-29", // semaine du 23/11 : 4/3 réussie
        "2026-12-01", "2026-12-03",                             // semaine du 30/11 : 2/3, en cours
    ],
};

//#region project
test(`parseSteps(): Crée un tableau d'objets pour chaque étape dans un projet. `, () => {
    assert.deepEqual(parseSteps("Squat 100 kg \n \n Bench 80 kg "),
    [{text: "Squat 100 kg", done: false}, {text: "Bench 80 kg", done: false}]);
})

test(`projectProgress(): Compte les étapes réalisées.`, () => {
    assert.deepEqual(projectProgress(project1), {done: 3, total: 3});
    assert.deepEqual(projectProgress(project2), {done: 1, total: 3});
    assert.deepEqual(projectProgress(project3), {done: 0, total: 0});
})

test(`isProjectComplete(): Regarde si toutes les étapes d'un projet ont été réalisées.`, () => {
    assert.deepEqual(isProjectComplete(project1), true);
    assert.deepEqual(isProjectComplete(project2), false);
    assert.deepEqual(isProjectComplete(project3), true);
})

test("mergeSteps(oldSteps, text): reparse les étapes en gardant la coche de celles qui n'ont pas changé.", () => {
    const old = [{text: "Bench 70 kg", done: true}, {text: "Bench 75 kg", done: false}, {text: "Bench 80 kg", done: true}];
    assert.deepEqual(mergeSteps(old, "Bench 70 kg\nBench 80 kg\nBench 85 kg"),
        [{text: "Bench 70 kg", done: true}, {text: "Bench 80 kg", done: true}, {text: "Bench 85 kg", done: false}]);
    // renommée = nouvelle étape, pas cochée
    assert.deepEqual(mergeSteps(old, "Bench 70kg"), [{text: "Bench 70kg", done: false}]);
    // deux lignes identiques : une seule récupère l'ancienne coche
    assert.deepEqual(mergeSteps([{text: "A", done: true}], "A\nA"), [{text: "A", done: true}, {text: "A", done: false}]);
    assert.deepEqual(mergeSteps(old, ""), []);
    assert.equal(old.length, 3, "l'ancien tableau ne doit pas être modifié");
})
//#endregion

//#region level
test("totalXp(): Renvoie un entier de l'xp total gagné avec tous les projets, toutes les étapes dans les projets. ", () => {
    assert.deepEqual(totalXp(state1), 150);
})

test("totalXp(): compte aussi l'XP des habitudes.", () => {
    // project2 : 1 étape = 50 ; gym = 9 jours × 10 + 2 semaines réussies × 150 = 390
    const withHabit = {...project2, habits: [gym]};
    assert.equal(projectXp(withHabit), 440);
    assert.equal(projectXp(project1), 150, "un projet sans champ habits marche encore");
    assert.equal(totalXp({projects: [project1, withHabit]}), 590);
    assert.deepEqual(levelFromXp(590), {level: 3, xp: 290, need: 300});
})

test("levelFromXp(): renvoie un objet avec le niveau, l'xp et l'xpNeed actuels", () => {
    assert.deepEqual(levelFromXp(0), {level: 1, xp: 0, need: 100});
    assert.deepEqual(levelFromXp(99), {level: 1, xp: 99, need: 100});
    assert.deepEqual(levelFromXp(100), {level: 2, xp: 0, need: 200});
    assert.deepEqual(levelFromXp(300), {level: 3, xp: 0, need: 300});
    assert.deepEqual(levelFromXp(1000), {level: 5, xp: 0, need: 500});
    assert.deepEqual(levelFromXp(350), {level: 3, xp: 50, need: 300});
    assert.deepEqual(levelFromXp(850), {level: 4, xp: 250, need: 400});
})
//#endregion

//#region date
test("daysLeft(): renvoie en entier le nombre de jours restants avant la deadline. ", () => {
    assert.deepEqual(daysLeft("2026-10-30", "2026-10-22"), 8);
    assert.deepEqual(daysLeft("2026-10-22", "2026-10-22"), 0);
    assert.deepEqual(daysLeft("2026-10-20", "2026-10-22"), -2);
    assert.deepEqual(daysLeft("2026-11-02", "2026-10-28"), 5);
    assert.deepEqual(daysLeft("2026-10-26", "2026-10-24"), 2);
    assert.deepEqual(daysLeft("2027-01-01", "2026-12-31"), 1);
});

test("todayString(): Convertis une date locale au format string ISO. ", () => {
    assert.deepEqual(todayString(new Date(2026, 9, 22, 0, 30)), "2026-10-22");
    assert.deepEqual(todayString(new Date(2026, 0, 5)), "2026-01-05");
});

test("deadlineLabel(days): Permet d'obtenir le string relatif à un retard dans la deadline ou dans combien de temps est cette deadline. ", () => {
    assert.deepEqual(deadlineLabel(5), "J-5");
    assert.deepEqual(deadlineLabel(-2), "2 days late");
    assert.deepEqual(deadlineLabel(-1), "1 day late");
});

test("isDateString(value): vrai seulement pour le format AAAA-MM-JJ.", () => {
    assert.equal(isDateString("2026-12-04"), true);
    assert.equal(isDateString("2026-12-4"), false);
    assert.equal(isDateString(""), false);
    assert.equal(isDateString(undefined), false);
    assert.equal(isDateString(20261204), false);
});

test("addDays(date, days): avance ou recule de n jours, même en changeant de mois ou d'année.", () => {
    assert.equal(addDays("2026-12-04", 1), "2026-12-05");
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2026-12-04", -7), "2026-11-27");
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
    assert.equal(addDays("2028-03-01", -1), "2028-02-29", "2028 est bissextile");
    assert.equal(addDays("2026-10-25", 1), "2026-10-26", "le jour du changement d'heure ne pose pas de souci");
});

test("dayOfWeek(date) et weekStart(date): la semaine va du lundi (0) au dimanche (6).", () => {
    assert.equal(dayOfWeek("2026-11-30"), 0);
    assert.equal(dayOfWeek("2026-12-04"), 4);
    assert.equal(dayOfWeek("2026-12-06"), 6);
    assert.equal(weekStart("2026-12-04"), "2026-11-30");
    assert.equal(weekStart("2026-11-30"), "2026-11-30");
    assert.equal(weekStart("2026-12-06"), "2026-11-30", "le dimanche appartient à la semaine qui a commencé le lundi d'avant");
    assert.equal(weekStart("2026-12-07"), "2026-12-07");
    assert.equal(weekStart("2027-01-01"), "2026-12-28");
});

test("lastDays(today, n): les n derniers jours, aujourd'hui compris, du plus ancien au plus récent.", () => {
    assert.deepEqual(lastDays("2026-12-04", 3), ["2026-12-02", "2026-12-03", "2026-12-04"]);
    assert.deepEqual(lastDays("2027-01-01", 2), ["2026-12-31", "2027-01-01"]);
    assert.equal(lastDays("2026-12-04", 7).length, 7);
});
//#endregion

//#region habits
test("setDateDone(dates, date, done): ajoute ou retire un jour, sans doublon, trié.", () => {
    assert.deepEqual(setDateDone(["2026-12-01"], "2026-12-03", true), ["2026-12-01", "2026-12-03"]);
    assert.deepEqual(setDateDone(["2026-12-03"], "2026-12-01", true), ["2026-12-01", "2026-12-03"]);
    assert.deepEqual(setDateDone(["2026-12-01"], "2026-12-01", true), ["2026-12-01"]);
    assert.deepEqual(setDateDone(["2026-12-01", "2026-12-03"], "2026-12-01", false), ["2026-12-03"]);
    assert.deepEqual(setDateDone([], "2026-12-01", false), []);
    const dates = ["2026-12-01"];
    setDateDone(dates, "2026-12-02", true);
    assert.deepEqual(dates, ["2026-12-01"], "le tableau de départ ne doit pas être modifié");
});

test("habitWeekCount(habit, today): jours faits dans la semaine de today.", () => {
    assert.equal(habitWeekCount(gym, "2026-12-04"), 2);
    assert.equal(habitWeekCount(gym, "2026-12-06"), 2);
    assert.equal(habitWeekCount(gym, "2026-11-29"), 4);
    assert.equal(habitWeekCount(gym, "2026-12-07"), 0);
});

test("successfulWeeks(habit) et habitXp(habit): 10 XP par jour, 150 XP par semaine réussie.", () => {
    assert.equal(successfulWeeks(gym), 2);
    assert.equal(habitXp(gym), 390);
    const today = {...gym, dates: [...gym.dates, "2026-12-04"]}; // 3/3 cette semaine
    assert.equal(successfulWeeks(today), 3);
    assert.equal(habitXp(today), 550);
    assert.equal(habitXp({...gym, dates: []}), 0);
});

test("habitStreak(habit, today): semaines réussies d'affilée ; la semaine en cours ne casse rien.", () => {
    assert.equal(habitStreak(gym, "2026-12-04"), 2, "cette semaine 2/3 : la série reste à 2");
    assert.equal(habitStreak({...gym, dates: [...gym.dates, "2026-12-04"]}, "2026-12-04"), 3);
    assert.equal(habitStreak(gym, "2026-12-07"), 0, "la semaine du 30/11 a raté son objectif");
    const broken = {...gym, dates: ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-17", "2026-11-23", "2026-11-24", "2026-11-25"]};
    assert.equal(habitStreak(broken, "2026-12-04"), 1, "la semaine du 16/11 (1/3) coupe la série");
    assert.equal(habitStreak({...gym, dates: []}, "2026-12-04"), 0);
    assert.equal(habitStreak({...gym, perWeek: 0}, "2026-12-04"), 0, "garde-fou contre la boucle infinie");
});
//#endregion

//#region inventory functions
test("currencyEarned(level): Calcule le nombre de monnaies que l'on possède en fonction du niveau actuel.", () => {
    assert.equal(currencyEarned(1), 10);
    assert.equal(currencyEarned(3), 30);
    assert.equal(currencyEarned(10), 100);
})

test("currencySpent(inventory): Calcule le nombre de monnaies que l'on a dépensées avec l'inventaire actuel.", () => {
    assert.equal(currencySpent([]), 0);
    assert.equal(currencySpent(["1"]), 10);
    assert.equal(currencySpent(["1", "1", "3"]), 30);
})

test("currencyBalance(state): Calcule la monnaie réelle que le joueur possède en fonction de ce qu'il a dépensé et ce qu'il a gagné.", () => {
    assert.equal(currencyBalance(state1), 20);
    assert.equal(currencyBalance(state2), 10);
    assert.equal(currencyBalance(state3), -10);
    assert.equal(currencyBalance(state4), 0);
})

test("canPull(state): vérifie si le joueur a assez de monnaie pour invoquer.", () => {
    assert.equal(canPull(state1), true);
    assert.equal(canPull(state2), true);
    assert.equal(canPull(state3), false);
    assert.equal(canPull(state4), false);
})

test("nextPullLevel(inventory): niveau à atteindre pour pouvoir refaire un tirage.", () => {
    assert.equal(nextPullLevel([]), 1);
    assert.equal(nextPullLevel(["1"]), 2);
    assert.equal(nextPullLevel(["1", "1", "3"]), 4);
})

test("rollRarity(zero_to_one_nb): Retourne un nombre au hasard entre 0 et 1.", () => {
    assert.equal(rollRarity(.59), 3);
    assert.equal(rollRarity(.6), 3);
    assert.equal(rollRarity(.61), 4);
    assert.equal(rollRarity(.89), 4);
    assert.equal(rollRarity(.9), 4);
    assert.equal(rollRarity(.91), 5);
    assert.equal(rollRarity(1), 5);
    assert.equal(rollRarity(0), 3);
})

// Catalogue de test, pas weapons.js : le vrai catalogue va grossir,
// et ces valeurs attendues ne doivent pas changer à chaque nouvelle arme.
const catalog = [
    {id: 1, name: "Wolf's Gravestone", rarity: 5},
    {id: 2, name: "Freedom Sworn", rarity: 5},
    {id: 3, name: "Oak Sword", rarity: 3},
];

test("pickWeapon(catalog, rarity, zero_to_one_nb): choisis au hasard une arme de la rareté dans le catalogue.", () => {
    assert.deepEqual(pickWeapon(catalog, 5, .5), catalog[0]);
    assert.deepEqual(pickWeapon(catalog, 5, .6), catalog[1]);
    assert.deepEqual(pickWeapon(catalog, 4, .6), null);
    assert.deepEqual(pickWeapon(catalog, 5, 0), catalog[0]);
    assert.deepEqual(pickWeapon(catalog, 5, .9999), catalog[1]);
    assert.deepEqual(pickWeapon(catalog, 3, .42), catalog[2]);
})

test("weaponCounts(inventory): combien de fois on a tiré chaque arme.", () => {
    assert.deepEqual(weaponCounts([]), new Map());
    assert.deepEqual(weaponCounts([{weaponId: 3}, {weaponId: 3}, {weaponId: 12}]), new Map([[3, 2], [12, 1]]));
})
//#endregion
