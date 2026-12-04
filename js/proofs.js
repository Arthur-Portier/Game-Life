// Photos et vidéos (preuves + photo de profil) rangées dans IndexedDB.
// Pourquoi pas localStorage ? Il ne stocke que du texte, environ 5 Mo en tout.
// IndexedDB stocke de vrais fichiers (Blob) et des centaines de Mo.
// Son API est asynchrone : chaque fonction d'ici renvoie une Promise (→ await).
import { makeId } from "./storage.js";

const DB_NAME = "gamelife";
const DB_VERSION = 1;
const MAX_PROOF_SIDE = 1600;  // px : une photo d'iPhone passe d'environ 3 Mo à 300 Ko
const MAX_AVATAR_SIDE = 1200;

let opening = null;

function openDb(){
    opening ??= new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        // Appelé seulement à la création de la base (ou si DB_VERSION augmente) :
        // c'est ici qu'on crée les « tables » (object stores).
        request.onupgradeneeded = () => {
            const db = request.result;
            const proofs = db.createObjectStore("proofs", { keyPath: "id" });
            proofs.createIndex("projectId", "projectId"); // pour retrouver les preuves d'un projet
            db.createObjectStore("files"); // clé libre : "avatar" → Blob
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    return opening;
}

// IndexedDB parle en événements (onsuccess, oncomplete…) : on l'emballe dans une Promise.
// Elle se résout à la fin de la transaction, quand c'est vraiment écrit.
async function transaction(storeName, mode, work){
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const request = work(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(request?.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
    });
}

export async function addProof({ projectId, label, date, file }){
    const blob = await shrinkImage(file, MAX_PROOF_SIDE);
    const proof = {
        id: makeId(),
        projectId,
        label,
        date,
        type: blob.type || file.type,
        blob,
        createdAt: Date.now(),
    };
    await transaction("proofs", "readwrite", store => store.add(proof));
    return proof.id;
}

export async function listProofs(projectId){
    const proofs = await transaction("proofs", "readonly", store => store.index("projectId").getAll(projectId));
    return proofs.sort((a, b) => b.createdAt - a.createdAt); // les plus récentes d'abord
}

export async function countProofs(projectIds){
    const counts = new Map();
    await transaction("proofs", "readonly", store => {
        const index = store.index("projectId");
        for (const id of projectIds){
            const request = index.count(id);
            request.onsuccess = () => counts.set(id, request.result);
        }
    });
    return counts;
}

export function deleteProof(id){
    return transaction("proofs", "readwrite", store => store.delete(id));
}

export async function deleteProjectProofs(projectId){
    const ids = await transaction("proofs", "readonly", store => store.index("projectId").getAllKeys(projectId));
    await transaction("proofs", "readwrite", store => {
        for (const id of ids){
            store.delete(id);
        }
    });
}

export async function saveAvatar(file){
    const blob = await shrinkImage(file, MAX_AVATAR_SIDE);
    await transaction("files", "readwrite", store => store.put(blob, "avatar"));
}

export function loadAvatar(){
    return transaction("files", "readonly", store => store.get("avatar")); // undefined si aucune
}

export function deleteAvatar(){
    return transaction("files", "readwrite", store => store.delete("avatar"));
}

// Réduit une photo avant de la ranger (les vidéos sont gardées telles quelles).
// On décode via <img> parce que le navigateur y applique l'orientation EXIF :
// sinon certaines photos d'iPhone ressortiraient couchées.
// Au moindre souci (format illisible, vieux navigateur…), on garde le fichier d'origine.
async function shrinkImage(file, maxSide){
    if (!file.type.startsWith("image/") || file.type === "image/gif"){
        return file;
    }
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        const type = file.type === "image/png" ? "image/png" : "image/jpeg"; // PNG : garde la transparence
        const blob = await new Promise(resolve => canvas.toBlob(resolve, type, 0.85));
        return blob !== null && blob.size < file.size ? blob : file;
    }
    catch {
        return file;
    }
    finally {
        URL.revokeObjectURL(url);
    }
}
