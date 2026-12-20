/**
 * storage.js — Sauvegarde du plan : localStorage (automatique), export et import JSON.
 *
 * Format d'un plan :
 * {
 *   "version": 1,
 *   "room": { "name": "Chambre", "length": 5, "width": 4, "height": 2.5 },
 *   "openings": [{ "type": "door", "wall": "sud", "offset": 1.2, "width": 0.9, "height": 2.04, "sill": 0 }],
 *   "furniture": [{ "type": "lit", "x": -1.4, "z": -1, "rotation": 0 },
 *                 { "type": "cloison", "x": 0.5, "z": 0, "rotation": 1, "length": 2.4 }]
 * }
 * x / z sont en mètres (centre de la pièce = 0), rotation en quarts de tour (0 à 3).
 */
import { CATALOG, PARTITION_LIMITS } from './furniture.js';
import { WALLS, OPENING_TYPES, ROOM_LIMITS } from './room.js';

export const PLAN_VERSION = 1;
const STORAGE_KEY = 'room-planner-3d:plan';

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Vérifie et nettoie un plan (fichier importé ou sauvegarde locale).
 * Les éléments inconnus ou incomplets sont ignorés ; les valeurs hors bornes sont corrigées.
 * @throws {Error} si le plan est inutilisable
 */
export function validatePlan(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Le fichier ne contient pas un plan valide.');
  }
  if (isNumber(raw.version) && raw.version > PLAN_VERSION) {
    throw new Error(`Version de plan non prise en charge (${raw.version}).`);
  }

  const r = raw.room;
  if (!r || !isNumber(r.length) || !isNumber(r.width) || !isNumber(r.height)) {
    throw new Error('Dimensions de la pièce manquantes ou invalides.');
  }
  const room = {
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 40) : 'Pièce',
    length: clamp(r.length, ROOM_LIMITS.length.min, ROOM_LIMITS.length.max),
    width: clamp(r.width, ROOM_LIMITS.width.min, ROOM_LIMITS.width.max),
    height: clamp(r.height, ROOM_LIMITS.height.min, ROOM_LIMITS.height.max),
  };

  const openings = (Array.isArray(raw.openings) ? raw.openings : [])
    .filter((o) => o && OPENING_TYPES[o.type] && WALLS[o.wall] && isNumber(o.offset))
    .map((o) => {
      const def = OPENING_TYPES[o.type];
      const sill = o.type === 'door' ? 0 : isNumber(o.sill) ? clamp(o.sill, 0, room.height - 0.3) : def.sill;
      return {
        type: o.type,
        wall: o.wall,
        offset: o.offset,
        width: isNumber(o.width) ? clamp(o.width, 0.4, 3) : def.width,
        height: isNumber(o.height)
          ? clamp(o.height, 0.3, room.height - sill)
          : Math.min(def.height, room.height - sill),
        sill,
      };
    });

  const furniture = (Array.isArray(raw.furniture) ? raw.furniture : [])
    .filter((f) => f && CATALOG[f.type] && isNumber(f.x) && isNumber(f.z))
    .map((f) => ({
      type: f.type,
      x: f.x,
      z: f.z,
      rotation: isNumber(f.rotation) ? ((Math.round(f.rotation) % 4) + 4) % 4 : 0,
      ...(CATALOG[f.type].resizable && isNumber(f.length)
        ? { length: clamp(f.length, PARTITION_LIMITS.min, PARTITION_LIMITS.max) }
        : {}),
    }));

  return { version: PLAN_VERSION, room, openings, furniture };
}

/* -------------------------------------------------------------------------- */
/*  localStorage                                                              */
/* -------------------------------------------------------------------------- */

/** Enregistre le plan dans le navigateur. Renvoie false si le stockage est indisponible. */
export function saveToLocalStorage(plan) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
    return true;
  } catch {
    return false; // navigation privée, quota dépassé…
  }
}

/** Charge le dernier plan enregistré, ou null s'il n'y en a pas (ou s'il est corrompu). */
export function loadFromLocalStorage() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    return text ? validatePlan(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

/** Enregistre une préférence d'affichage (indépendante du plan). */
export function savePreference(name, value) {
  try {
    localStorage.setItem(`room-planner-3d:pref:${name}`, JSON.stringify(value));
  } catch {
    // stockage indisponible : la préférence ne sera simplement pas conservée
  }
}

/** Lit une préférence d'affichage, ou renvoie la valeur par défaut. */
export function loadPreference(name, fallback) {
  try {
    const text = localStorage.getItem(`room-planner-3d:pref:${name}`);
    return text === null ? fallback : JSON.parse(text);
  } catch {
    return fallback;
  }
}

/**
 * Crée une sauvegarde automatique « anti-rebond » : plusieurs modifications
 * rapprochées ne déclenchent qu'une seule écriture.
 * @param {() => object} getPlan fonction qui renvoie le plan courant
 * @param {(ok:boolean) => void} [onSaved] appelée après chaque écriture
 * @param {number} [delay] délai en millisecondes
 * @returns {{ schedule: () => void, flush: () => void }}
 */
export function createAutoSaver(getPlan, onSaved = () => {}, delay = 400) {
  let timer = null;
  const flush = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    onSaved(saveToLocalStorage(getPlan()));
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  };
  // Écriture immédiate si l'onglet est fermé ou masqué juste après une modification
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  return { schedule, flush };
}

/* -------------------------------------------------------------------------- */
/*  Export / import de fichiers                                               */
/* -------------------------------------------------------------------------- */

/** Télécharge le plan au format JSON. */
export function exportPlanToFile(
  plan,
  filename = `plan-piece-${new Date().toISOString().slice(0, 10)}.json`,
) {
  const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Lit un fichier JSON choisi par l'utilisateur et renvoie le plan validé.
 * @param {File} file
 */
export async function readPlanFromFile(file) {
  if (!file) throw new Error('Aucun fichier sélectionné.');
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error("Fichier illisible : ce n'est pas un JSON valide.");
  }
  return validatePlan(raw);
}
