import { test } from "node:test";
import assert from "node:assert/strict";
import { makeCard, encodeCard, decodeCard, sanitizeCard, upsertFriend } from "../js/card.js";

const state = {
    playerId: "p1",
    name: "Arthurooo",
    nickname: "loser",
    projects: [{
        id: "a",
        title: "Force 💪 é",
        steps: [{text: "Bench 100 kg", done: true}, {text: "Squat 100 kg", done: false}],
        due: "2026-12-31",
        habits: [{id: "h", title: "Gym", perWeek: 3, dates: ["2026-11-23", "2026-11-25", "2026-11-27", "2026-12-01"]}],
    }],
    inventory: [{weaponId: 3, date: "2026-12-01"}, {weaponId: 3, date: "2026-12-02"}, {weaponId: 12, date: "2026-12-03"}],
    equipped: 12,
    friends: [],
};

// XP : 1 étape × 50 + 4 jours × 10 + 1 semaine réussie (23/11 : 3/3) × 150 = 240 → niveau 2
const expected = {
    id: "p1",
    name: "Arthurooo",
    nickname: "loser",
    level: 2,
    xp: 240,
    date: "2026-12-04",
    projects: [{title: "Force 💪 é", icon: "", done: 1, total: 2, due: "2026-12-31"}],
    habits: [{title: "Gym", perWeek: 3, week: 1, streak: 1}],
    weapons: [3, 12],
    equipped: 12,
};

test("makeCard(state, today): résumé de la progression à partager.", () => {
    assert.deepEqual(makeCard(state, "2026-12-04"), expected);
});

test("encodeCard / decodeCard: aller-retour, accents et emoji compris.", () => {
    const code = encodeCard(expected);
    assert.ok(code.startsWith("GL1."));
    assert.deepEqual(decodeCard(code), expected);
});

test("decodeCard(text): tolère les espaces, retours à la ligne et texte autour.", () => {
    const code = encodeCard(expected);
    const cut = `${code.slice(0, 20)}\n ${code.slice(20)}  `;
    assert.deepEqual(decodeCard(cut), expected);
    assert.deepEqual(decodeCard(`My card: ${code}`), expected);
});

test("decodeCard(text): null pour tout ce qui n'est pas une carte.", () => {
    assert.equal(decodeCard("hello"), null);
    assert.equal(decodeCard(""), null);
    assert.equal(decodeCard("GL1.!!!"), null);
    assert.equal(decodeCard(`GL1.${btoa("not json")}`), null);
    assert.equal(decodeCard(`GL1.${btoa(JSON.stringify({name: "No id"}))}`), null);
});

test("sanitizeCard(card): ne garde que les champs attendus, avec le bon type.", () => {
    const dirty = {
        id: "x",
        name: "Bob",
        level: "9",
        projects: [{title: "<img src=x onerror=alert(1)>", done: 2, total: 1, due: "tomorrow"}],
        habits: "nope",
        weapons: [1, "2", 3.5],
        extra: true,
    };
    assert.deepEqual(sanitizeCard(dirty), {
        id: "x",
        name: "Bob",
        nickname: "",
        level: 1,
        xp: 0,
        date: "",
        projects: [{title: "<img src=x onerror=alert(1)>", icon: "", done: 2, total: 1, due: ""}],
        habits: [],
        weapons: [1],
        equipped: null,
    });
    assert.equal(sanitizeCard(null), null);
    assert.equal(sanitizeCard([]), null);
});

test("upsertFriend(friends, card): ajoute, ou remplace à la même place (même id).", () => {
    const a = {id: "a", name: "A"};
    const b = {id: "b", name: "B"};
    const b2 = {id: "b", name: "B v2"};
    assert.deepEqual(upsertFriend([], a), [a]);
    assert.deepEqual(upsertFriend([a, b], b2), [a, b2]);
    assert.deepEqual(upsertFriend([b, a], b2), [b2, a]);
    const friends = [a];
    upsertFriend(friends, b);
    assert.deepEqual(friends, [a], "le tableau de départ ne doit pas être modifié");
});

test("sanitizeCard(card): l'icône d'une quête reste un emoji court.", () => {
    const card = sanitizeCard({id: "x", name: "Bob", projects: [{title: "HZD", icon: "🎮"}, {title: "Long", icon: "🎮🎮🎮🎮🎮🎮"}, {title: "Bad", icon: 42}]});
    assert.deepEqual(card.projects.map(project => project.icon), ["🎮", "🎮🎮🎮🎮", ""]);
});
