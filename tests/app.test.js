import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";

// Contrôles de santé de l'app : les erreurs bêtes qu'aucun test de rules.js ne voit,
// et qui cassent une page entière (écran vide) dans le navigateur.

const root = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");

// Chaque page, avec les scripts qui y cherchent des éléments par id.
const pages = {
    "index.html": ["js/home.js", "js/render.js"],
    "html/projects.html": ["js/projects.js", "js/render.js"],
    "html/inventory.html": ["js/inventory.js", "js/render.js"],
    "html/friends.html": ["js/friends.js", "js/render.js"],
};

test("chaque id utilisé par getElementById existe dans le HTML de la page", () => {
    for (const [page, scripts] of Object.entries(pages)){
        const html = read(page);
        for (const script of scripts){
            for (const [, id] of read(script).matchAll(/getElementById\("([^"]+)"\)/g)){
                assert.ok(html.includes(`id="${id}"`), `${page} : pas d'élément id="${id}" (utilisé par ${script})`);
            }
        }
    }
});

test("chaque page charge bien son script", () => {
    for (const [page, [script]] of Object.entries(pages)){
        const src = page.startsWith("html/") ? `../${script}` : script;
        assert.ok(read(page).includes(`<script type="module" src="${src}">`), `${page} ne charge pas ${src}`);
    }
});

test("chaque import relatif finit par .js et pointe vers un fichier qui existe", () => {
    for (const file of readdirSync(new URL("js/", root))){
        for (const [, path] of read(`js/${file}`).matchAll(/from "(\.[^"]+)"/g)){
            assert.ok(path.endsWith(".js"), `js/${file} : import "${path}" sans .js (le navigateur ne le trouvera pas)`);
            assert.ok(existsSync(new URL(path, new URL(`js/${file}`, root))), `js/${file} : "${path}" n'existe pas`);
        }
    }
});

test("sw.js : chaque fichier mis en cache existe, et aucun fichier de l'app n'est oublié", () => {
    const list = read("sw.js").match(/const FILES = \[([\s\S]*?)\];/)[1];
    const cached = [...list.matchAll(/"([^"]+)"/g)].map(match => match[1]);
    for (const file of cached){
        assert.ok(existsSync(new URL(file, root)), `sw.js met en cache "${file}", qui n'existe pas`);
    }
    const appFiles = ["index.html", "style.css", "manifeste.json"];
    for (const folder of ["html", "js", "images", "fonts"]){
        for (const name of readdirSync(new URL(`${folder}/`, root), { recursive: true })){
            const file = `${folder}/${name}`;
            if (statSync(new URL(file, root)).isFile()){
                appFiles.push(file);
            }
        }
    }
    for (const file of appFiles){
        assert.ok(cached.includes(file), `sw.js : "${file}" manque dans FILES (il ne marchera pas hors ligne)`);
    }
});

// Si ce lien casse, le site se publie quand même mais les téléphones ne se mettent plus jamais à jour.
test("mises à jour : le déploiement écrit le numéro de version dans sw.js, et pwa.js sait le relire", () => {
    assert.ok(read("sw.js").includes('\nconst VERSION = "dev";'), 'sw.js doit garder la ligne : const VERSION = "dev";');
    assert.ok(read(".github/workflows/deploy.yml").includes('s/^const VERSION = \\"dev\\";/'),
        "deploy.yml doit remplacer cette ligne de sw.js (commande sed)");
    assert.ok(read("sw.js").includes("const CACHE = `gamelife-${VERSION}`;"), "sw.js : le nom du cache a changé");
    assert.ok(read("js/pwa.js").includes('const CACHE_PREFIX = "gamelife-";'), "pwa.js : CACHE_PREFIX ≠ préfixe des caches de sw.js");
});

test("manifeste.json est du JSON valide, avec ses icônes", () => {
    const manifest = JSON.parse(read("manifeste.json"));
    for (const icon of manifest.icons){
        assert.ok(existsSync(new URL(icon.src, root)), `icône introuvable : ${icon.src}`);
    }
});
