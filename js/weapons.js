// Catalogue = les données fixes du jeu (≠ state, qui contient ce que le JOUEUR a fait).
// - id : ne jamais changer ni réutiliser un id, l'inventaire sauvegardé y fait référence.
// - image : chemin depuis la racine du site (la page la transforme avec assetUrl, dans render.js).
// - Il faut au moins une arme par rareté (3, 4, 5) : un test le vérifie.
export const weapons = [
    { id: 1, name: "Wolf's Gravestone", rarity: 5, image: "images/Mort-du-loup.png" },
    { id: 2, name: "Freedom Sworn", rarity: 5, image: "images/Liberty.png" },
    { id: 3, name: "Oak Sword", rarity: 3, image: "images/weapons/oak-sword.svg" },
    { id: 4, name: "Iron Axe", rarity: 3, image: "images/weapons/iron-axe.svg" },
    { id: 5, name: "Yew Bow", rarity: 3, image: "images/weapons/yew-bow.svg" },
    { id: 6, name: "Ashwood Spear", rarity: 3, image: "images/weapons/ashwood-spear.svg" },
    { id: 7, name: "Rusty Dagger", rarity: 3, image: "images/weapons/rusty-dagger.svg" },
    { id: 8, name: "Thunder Edge", rarity: 4, image: "images/weapons/thunder-edge.svg" },
    { id: 9, name: "Ember Axe", rarity: 4, image: "images/weapons/ember-axe.svg" },
    { id: 10, name: "Crescent Bow", rarity: 4, image: "images/weapons/crescent-bow.svg" },
    { id: 11, name: "Glacier Pike", rarity: 4, image: "images/weapons/glacier-pike.svg" },
    { id: 12, name: "Solar Greatsword", rarity: 5, image: "images/weapons/solar-greatsword.svg" },
    { id: 13, name: "Void Scythe", rarity: 5, image: "images/weapons/void-scythe.svg" },
];
