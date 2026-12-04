import { load, save } from "./storage.js";
import { canPull, currencyBalance, nextPullLevel, pickWeapon, rollRarity, todayString, weaponCounts, CURRENCY_PULL } from "./rules.js";
import { renderPlayer, el, assetUrl } from "./render.js";
import { showToast } from "./ui.js";
import { weapons } from "./weapons.js";
import { setupApp } from "./pwa.js";
import { setSound, playSound } from "./fx.js";

const state = load();
setSound(state.prefs.sound);

const pullButton = document.getElementById("pull");
const pullDialog = document.getElementById("pull-dialog");
let lastPulled = null;

// Les deux Math.random() sont ici, dans la page, et pas dans rules.js :
// rollRarity et pickWeapon reçoivent le hasard en paramètre, donc restent testables.
pullButton.addEventListener("click", () => {
    if (!canPull(state)){
        return;
    }
    const rarity = rollRarity(Math.random());
    const weapon = pickWeapon(weapons, rarity, Math.random());
    const isNew = !weaponCounts(state.inventory).has(weapon.id);
    // On ne stocke que le tirage : la monnaie restante se recalcule (currencyBalance).
    state.inventory.push({ weaponId: weapon.id, date: todayString(new Date()) });
    save(state);
    render();
    showPull(weapon, isNew);
});

function showPull(weapon, isNew){
    lastPulled = weapon;
    document.getElementById("pull-card").className = `pull-card rarity-${weapon.rarity}`;
    document.getElementById("pull-image").src = assetUrl(weapon.image);
    document.getElementById("pull-name").textContent = weapon.name;
    document.getElementById("pull-stars").textContent = "★".repeat(weapon.rarity);
    document.getElementById("pull-new").hidden = !isNew;
    document.getElementById("pull-equip").hidden = state.equipped === weapon.id;
    pullDialog.showModal();
    playSound(weapon.rarity === 5 ? "legendary" : "pull");
}

document.getElementById("pull-close").addEventListener("click", () => pullDialog.close());
document.getElementById("pull-equip").addEventListener("click", () => {
    pullDialog.close();
    equip(lastPulled);
});

function equip(weapon){
    state.equipped = weapon.id;
    save(state);
    render();
    showToast(`${weapon.name} equipped ⚔️`);
}

function unequip(){
    state.equipped = null;
    save(state);
    render();
    showToast("Unequipped");
}

function render(){
    renderPlayer(state);
    pullButton.disabled = !canPull(state);
    pullButton.textContent = `Pull · ${CURRENCY_PULL} 💎`;
    const pulls = Math.floor(currencyBalance(state) / CURRENCY_PULL);
    document.getElementById("pull-hint").textContent = canPull(state)
        ? `You can pull ${pulls} time${pulls > 1 ? "s" : ""}.`
        : `Next pull at level ${nextPullLevel(state.inventory)}.`;

    const counts = weaponCounts(state.inventory);
    const sorted = [...weapons].sort((a, b) => b.rarity - a.rarity); // copie : on ne trie pas le catalogue
    document.getElementById("weapon-grid").replaceChildren(
        ...sorted.map(weapon => weaponTile(weapon, counts.get(weapon.id) ?? 0)));
    const owned = weapons.filter(weapon => counts.has(weapon.id)).length;
    document.getElementById("collection-count").textContent = `${owned}/${weapons.length}`;
}

// Toute la collection est affichée : les armes pas encore obtenues en silhouette « ??? ».
function weaponTile(weapon, count){
    const item = el("li");
    const tile = el("button", `weapon rarity-${weapon.rarity}`);
    tile.type = "button";
    const image = el("img");
    image.src = assetUrl(weapon.image);
    image.alt = "";
    tile.append(image, el("span", "weapon-name", count > 0 ? weapon.name : "???"),
        el("span", "weapon-stars", "★".repeat(weapon.rarity)));
    if (count === 0){
        tile.classList.add("locked");
        tile.disabled = true;
    }
    else {
        if (count > 1){
            tile.append(el("span", "weapon-count", `×${count}`));
        }
        const isEquipped = state.equipped === weapon.id;
        if (isEquipped){
            tile.classList.add("is-equipped");
        }
        tile.setAttribute("aria-label", `${weapon.name}, ${isEquipped ? "equipped, tap to unequip" : "tap to equip"}`);
        tile.addEventListener("click", () => isEquipped ? unequip() : equip(weapon));
    }
    item.append(tile);
    return item;
}

render();
setupApp(render);
