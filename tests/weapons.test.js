import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { weapons } from "../js/weapons.js";

// Tests de DONNÉES : ils protègent le catalogue quand tu ajoutes des armes.

test("weapons: chaque id est unique (l'inventaire sauvegardé s'y réfère).", () => {
    const ids = weapons.map(weapon => weapon.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.every(Number.isInteger));
});

test("weapons: au moins une arme par rareté, sinon pickWeapon renverrait null.", () => {
    for (const rarity of [3, 4, 5]){
        assert.ok(weapons.some(weapon => weapon.rarity === rarity), `aucune arme ${rarity}★`);
    }
    assert.ok(weapons.every(weapon => [3, 4, 5].includes(weapon.rarity)));
});

test("weapons: chaque image existe et chaque arme a un nom.", () => {
    for (const weapon of weapons){
        assert.ok(weapon.name.trim() !== "", `arme ${weapon.id} sans nom`);
        assert.ok(existsSync(new URL(`../${weapon.image}`, import.meta.url)), `image introuvable : ${weapon.image}`);
    }
});
