import { load, save } from "./storage.js";
import { daysLeft, deadlineLabel, todayString } from "./rules.js";
import { makeCard, encodeCard, decodeCard, upsertFriend } from "./card.js";
import { renderPlayer, el, assetUrl } from "./render.js";
import { showToast } from "./ui.js";
import { weapons } from "./weapons.js";
import { setupApp } from "./pwa.js";

const state = load();

function myCode(){
    return encodeCard(makeCard(state, todayString(new Date())));
}

// Partager sa carte : menu de partage de l'iPhone (Messages, WhatsApp…) s'il existe,
// sinon copie dans le presse-papiers, sinon on montre le code à copier à la main.
document.getElementById("share-card").addEventListener("click", async () => {
    const code = myCode();
    if (navigator.share){
        try {
            await navigator.share({ text: code });
            return;
        }
        catch (error){
            if (error.name === "AbortError"){
                return; // menu de partage fermé : rien à faire
            }
        }
    }
    try {
        await navigator.clipboard.writeText(code);
        showToast("Card copied: paste it in a message 📋");
    }
    catch {
        document.getElementById("my-code-details").open = true;
        showToast("Copy the code below");
    }
});

const friendForm = document.getElementById("friend-form");
friendForm.addEventListener("submit", event => {
    event.preventDefault(); // formulaire classique (pas method="dialog") : sans ça, la page se recharge
    const card = decodeCard(new FormData(friendForm).get("code"));
    if (card === null){
        showToast("That's not a GameLife card 🤔");
        return;
    }
    if (card.id === state.playerId){
        showToast("That's your own card 😄");
        return;
    }
    const known = state.friends.some(friend => friend.id === card.id);
    state.friends = upsertFriend(state.friends, card);
    save(state);
    friendForm.reset();
    render();
    showToast(known ? `${card.name} updated` : `${card.name} added 🎉`);
});

function render(){
    renderPlayer(state);
    document.getElementById("my-code").value = myCode();
    const today = todayString(new Date());
    document.getElementById("friends-list").replaceChildren(...state.friends.map(friend => friendCard(friend, today)));
    document.getElementById("no-friends").hidden = state.friends.length > 0;
}

// Tout ce qui vient de la carte d'un ami passe par textContent (via el) : jamais de HTML injecté.
function friendCard(friend, today){
    const card = el("li", "card friend");

    const head = el("div", "card-head");
    const weapon = weapons.find(candidate => candidate.id === friend.equipped);
    if (weapon){
        const image = el("img", "friend-weapon");
        image.src = assetUrl(weapon.image);
        image.alt = weapon.name;
        head.append(image);
    }
    const who = el("div", "card-title");
    who.append(el("h3", "", friend.name));
    if (friend.nickname !== ""){
        who.append(el("p", "friend-nickname", friend.nickname));
    }
    head.append(who, el("span", "friend-level", `Lv ${friend.level}`));
    card.append(head);

    card.append(el("p", "card-meta",
        `${friend.xp} XP · ${friend.weapons.length}/${weapons.length} weapons · card from ${friend.date || "?"}`));

    if (friend.projects.length > 0){
        const list = el("ul", "plain-list");
        for (const project of friend.projects){
            const progress = project.total > 0 ? ` — ${project.done}/${project.total}` : "";
            const deadline = project.due ? ` · ${deadlineLabel(daysLeft(project.due, today))}` : "";
            list.append(el("li", "", `${project.icon || "🎯"} ${project.title}${progress}${deadline}`));
        }
        card.append(el("h4", "card-subtitle", "Quests"), list);
    }

    if (friend.habits.length > 0){
        const list = el("ul", "plain-list");
        for (const habit of friend.habits){
            const streak = habit.streak > 0 ? ` · 🔥 ${habit.streak} wk` : "";
            list.append(el("li", "", `${habit.title} — ${habit.week}/${habit.perWeek} that week${streak}`));
        }
        card.append(el("h4", "card-subtitle", "Habits"), list);
    }

    const actions = el("div", "card-actions");
    const remove = el("button", "chip danger", "Remove");
    remove.type = "button";
    remove.addEventListener("click", () => {
        if (!confirm(`Remove ${friend.name}?`)){
            return;
        }
        state.friends = state.friends.filter(other => other.id !== friend.id);
        save(state);
        render();
    });
    actions.append(remove);
    card.append(actions);
    return card;
}

render();
setupApp(render);
