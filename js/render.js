// Morceaux d'affichage partagés par plusieurs pages.
import { levelFromXp, totalXp, percentDone, currencyBalance, habitStreak, habitWeekCount, lastDays, dayOfWeek, compareQuests, orderByIds } from "./rules.js";

// En-tête commun à toutes les pages : nom, niveau, barre d'XP, XP et monnaie.
export function renderPlayer(state){
    const stats = levelFromXp(totalXp(state));
    document.getElementById("name").textContent = state.name;
    // Le niveau s'affiche dans le blason (« LV » est écrit dans le HTML) : ici, juste le nombre.
    document.getElementById("level").textContent = stats.level;
    document.getElementById("remplissage").style.width = `${percentDone(stats.xp, stats.need)}%`;
    document.getElementById("xp").textContent = `${stats.xp}/${stats.need} XP`;
    const balance = currencyBalance(state);
    const wallet = document.getElementById("wallet");
    wallet.textContent = `${balance} 💎`;
    wallet.classList.toggle("debt", balance < 0);
}

// L'icône d'une quête (choisie dans la fenêtre « New quest »), 🎯 par défaut.
export function questIcon(project){
    return project.icon || "🎯";
}

// L'ordre des quêtes est figé tant que tu utilises la page : il est calculé (compareQuests) au premier
// affichage, puis à chaque retour dans l'app. Sans ça, cocher une étape ferait remonter sa quête en haut
// au milieu de ton geste, et le toucher suivant tomberait sur une autre quête.
// À créer AVANT setupApp() : notre écouteur doit oublier l'ordre avant que setupApp ne relance render().
export function questOrder(){
    let ids = null;
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible"){
            ids = null;
        }
    });
    return projects => {
        if (ids === null){
            ids = [...projects].sort(compareQuests).map(project => project.id);
        }
        return orderByIds(projects, ids);
    };
}

// Raccourci pour createElement + classe + texte. Toujours textContent, jamais innerHTML :
// un texte tapé par l'utilisateur (ou reçu d'un ami) reste du texte, pas du HTML.
export function el(tag, className = "", text = ""){
    const element = document.createElement(tag);
    if (className !== ""){
        element.className = className;
    }
    if (text !== ""){
        element.textContent = text;
    }
    return element;
}

// Les images du catalogue sont notées depuis la racine du site ("images/…").
// Un chemin relatif dans le HTML dépend de la PAGE (index.html ≠ html/inventory.html),
// alors que import.meta.url est l'adresse de CE fichier (…/js/render.js), la même partout :
// "../" depuis js/ ramène donc toujours à la racine, quelle que soit la page.
export function assetUrl(path){
    return new URL(`../${path}`, import.meta.url).href;
}

const DAY_LETTERS = "MTWTFSS";

// Une habitude avec sa case « fait aujourd'hui » (accueil + page Projects).
// onToggle(date, done, origin) est appelé quand on coche/décoche un jour
// (origin = position de la case, pour l'effet « +10 XP »).
// withHistory : ajoute les 7 derniers jours en pastilles, pour rattraper un oubli d'hier.
export function habitRow(habit, today, onToggle, withHistory = false){
    const row = el("li", "habit");
    const label = el("label");
    const checkbox = el("input");
    checkbox.type = "checkbox";
    checkbox.checked = habit.dates.includes(today);
    checkbox.addEventListener("change", () => onToggle(today, checkbox.checked, checkbox.getBoundingClientRect()));
    const info = el("span", "habit-info");
    info.append(el("span", "habit-title", habit.title), el("span", "habit-stats", habitStats(habit, today)));
    label.append(checkbox, info);
    row.append(label);
    if (withHistory){
        row.append(historyDots(habit, today, onToggle));
    }
    return row;
}

function habitStats(habit, today){
    const week = `${habitWeekCount(habit, today)}/${habit.perWeek} this week`;
    const streak = habitStreak(habit, today);
    return streak > 0 ? `${week} · 🔥 ${streak} wk` : week;
}

function historyDots(habit, today, onToggle){
    const dots = el("div", "history");
    for (const date of lastDays(today, 7)){
        const done = habit.dates.includes(date);
        const dot = el("button", done ? "dot done" : "dot", DAY_LETTERS[dayOfWeek(date)]);
        dot.type = "button";
        dot.setAttribute("aria-label", `${date}: ${done ? "done" : "not done"}`);
        dot.setAttribute("aria-pressed", String(done));
        if (date === today){
            dot.classList.add("today");
        }
        dot.addEventListener("click", () => onToggle(date, !done, dot.getBoundingClientRect()));
        dots.append(dot);
    }
    return dots;
}
