import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeState, load } from "../js/storage.js";

// Ids prévisibles pour les tests (le vrai makeId est aléatoire).
function idMaker(){
    let n = 0;
    return () => `id${++n}`;
}

// Node n'a pas de localStorage : on en fabrique un faux (une Map) le temps d'un test de load().
function withFakeStorage(initial, run){
    const data = new Map(Object.entries(initial));
    globalThis.localStorage = {
        getItem: key => data.has(key) ? data.get(key) : null,
        setItem: (key, value) => data.set(key, String(value)),
    };
    try {
        run(globalThis.localStorage);
    }
    finally {
        delete globalThis.localStorage;
    }
}

test("normalizeState(): rien de sauvegardé → state par défaut.", () => {
    const expected = {playerId: "id1", name: "Player", nickname: "Rookie", projects: [], inventory: [], equipped: null, friends: [], prefs: {sound: true}};
    assert.deepEqual(normalizeState({}, idMaker()), expected);
    assert.deepEqual(normalizeState(null, idMaker()), expected);
    assert.deepEqual(normalizeState("garbage", idMaker()), expected);
});

test("normalizeState(): migre une sauvegarde d'octobre (pas d'id, pas d'habits, pas d'inventory).", () => {
    const october = {
        name: "Arthurooo",
        nickname: "loser",
        projects: [{title: "Force", steps: [{text: "Bench 100 kg", done: true}], due: "2026-12-31"}],
        level: 3,
        xp: 40,
        xpNeed: 300,
    };
    assert.deepEqual(normalizeState(october, idMaker()), {
        playerId: "id1",
        name: "Arthurooo",
        nickname: "loser",
        projects: [{id: "id2", title: "Force", icon: "", steps: [{text: "Bench 100 kg", done: true}], due: "2026-12-31", habits: []}],
        inventory: [],
        equipped: null,
        friends: [],
        prefs: {sound: true},
    });
});

test("normalizeState(): normaliser deux fois ne change rien (et ne crée pas de nouveaux ids).", () => {
    const makeId = idMaker();
    const once = normalizeState({projects: [{title: "A", habits: [{title: "Gym"}]}]}, makeId);
    const twice = normalizeState(once, () => { throw new Error("aucun id ne devrait être créé"); });
    assert.deepEqual(twice, once);
});

test("normalizeState(): très vieilles formes de projets.", () => {
    const state = normalizeState({projects: ["Bench 100 kg", [], null, {title: "X", description: "a\n\nb"}]}, idMaker());
    assert.deepEqual(state.projects, [
        {id: "id2", title: "Bench 100 kg", icon: "", steps: [], due: "", habits: []},
        {id: "id3", title: "X", icon: "", steps: [{text: "a", done: false}, {text: "b", done: false}], due: "", habits: []},
    ]);
});

test("normalizeState(): étapes en simple texte (version du 10/10) → objets non cochés.", () => {
    const state = normalizeState({projects: [{title: "A", steps: ["Bench 70 kg", " ", "Bench 75 kg"]}]}, idMaker());
    assert.deepEqual(state.projects[0].steps, [{text: "Bench 70 kg", done: false}, {text: "Bench 75 kg", done: false}]);
});

test("load(): convertit une sauvegarde d'octobre, la ressauvegarde, et garde une copie brute de l'originale, une seule fois.", () => {
    const october = JSON.stringify({name: "Arthurooo", nickname: "loser",
        projects: [{title: "Force", steps: [{text: "Bench 100 kg", done: true}], due: "2026-12-31"}]});
    withFakeStorage({"Current State": october}, storage => {
        const state = load();
        assert.equal(state.name, "Arthurooo");
        assert.deepEqual(state.projects[0].steps, [{text: "Bench 100 kg", done: true}]);
        assert.equal(storage.getItem("Current State (before v1)"), october, "copie brute de l'originale");
        assert.deepEqual(JSON.parse(storage.getItem("Current State")), state, "state converti ressauvegardé");
        assert.deepEqual(load(), state, "2e chargement : mêmes ids, rien ne bouge");
        assert.equal(storage.getItem("Current State (before v1)"), october, "la copie n'est jamais écrasée");
    });
});

test("load(): sauvegarde illisible → copie (corrupted) et state par défaut ; rien sauvegardé → state par défaut.", () => {
    withFakeStorage({"Current State": "{not json"}, storage => {
        assert.equal(load().name, "Player");
        assert.equal(storage.getItem("Current State (corrupted)"), "{not json");
        assert.equal(storage.getItem("Current State (before v1)"), null);
    });
    withFakeStorage({}, storage => {
        assert.deepEqual(load().projects, []);
        assert.equal(storage.getItem("Current State (before v1)"), null);
    });
});

test("normalizeState(): habitudes réparées (perWeek hors limites, dates en double ou invalides).", () => {
    const state = normalizeState({projects: [{id: "p", title: "P", steps: [], habits: [
        {title: "Gym", perWeek: 12, dates: ["2026-12-02", "2026-12-01", "2026-12-02", "bad"]},
        {id: "h", title: "Read", perWeek: 3, dates: []},
    ]}]}, idMaker());
    assert.deepEqual(state.projects[0].habits, [
        {id: "id2", title: "Gym", perWeek: 7, dates: ["2026-12-01", "2026-12-02"]},
        {id: "h", title: "Read", perWeek: 3, dates: []},
    ]);
});

test("normalizeState(): inventaire en objets {weaponId, date}, les déchets en moins.", () => {
    const state = normalizeState({inventory: ["1", 3, {weaponId: 12, date: "2026-12-01"}, {foo: 1}, "abc", 0], equipped: 12}, idMaker());
    assert.deepEqual(state.inventory, [
        {weaponId: 1, date: ""},
        {weaponId: 3, date: ""},
        {weaponId: 12, date: "2026-12-01"},
    ]);
    assert.equal(state.equipped, 12);
});

test("normalizeState(): les amis invalides sont retirés.", () => {
    const friend = {id: "f", name: "Tom", nickname: "", level: 2, xp: 120, date: "2026-12-01", projects: [], habits: [], weapons: [], equipped: null};
    const state = normalizeState({friends: [friend, {name: "no id"}, "x"]}, idMaker());
    assert.deepEqual(state.friends, [friend]);
});

test("normalizeState(): icône, jour de chaque étape cochée, réglage du son.", () => {
    const state = normalizeState({
        prefs: {sound: false},
        projects: [{title: "Horizon", icon: " 🎮 ", steps: [
            {text: "Q1", done: true, doneOn: "2026-12-01"},
            {text: "Q2", done: true, doneOn: "hier"},          // date illisible → oubliée
            {text: "Q3", done: false, doneOn: "2026-12-02"},   // pas cochée → pas de date
        ]}, {title: "Bad icon", icon: "<script>alert(1)</script>"}],
    }, idMaker());
    assert.deepEqual(state.prefs, {sound: false});
    assert.equal(state.projects[0].icon, "🎮");
    assert.equal(state.projects[1].icon, "");
    assert.deepEqual(state.projects[0].steps, [
        {text: "Q1", done: true, doneOn: "2026-12-01"},
        {text: "Q2", done: true},
        {text: "Q3", done: false},
    ]);
    assert.deepEqual(normalizeState({prefs: "nope"}, idMaker()).prefs, {sound: true});
});
