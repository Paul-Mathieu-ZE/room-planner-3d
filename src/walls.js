/**
 * walls.js — Murs intérieurs dessinés par l'utilisateur.
 *
 * Un mur est un segment entre deux points du sol (a → b), d'une épaisseur donnée,
 * de la hauteur de la pièce. Il peut porter des portes et des fenêtres, construites
 * exactement comme celles des murs extérieurs (voir room.js).
 *
 * Repère : le même que la pièce (x ouest → est, z nord → sud, origine au centre).
 * La position d'une ouverture (offset) est mesurée depuis le milieu du mur, dans le sens a → b.
 */
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import {
  COLORS,
  OPENING_TYPES,
  OPENING_MARGIN,
  addWallBox,
  buildDoor,
  buildWindow,
  buildPlanSymbol,
  disposeObject,
  wallMaterial,
} from './room.js';

/** Épaisseurs proposées (m). */
export const WALL_TYPES = {
  0.07: 'Cloison fine — 7 cm',
  0.1: 'Cloison — 10 cm',
  0.2: 'Mur porteur — 20 cm',
};

/** Longueur minimale d'un mur (m). */
export const MIN_WALL_LENGTH = 0.2;

const SNAP_DISTANCE = 0.15; // aimantation sur les extrémités et les murs de la pièce (m)
const GRID = 0.05; // grille d'aimantation (m)

const round = (v, step = 0.001) => Math.round(v / step) * step;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const formatMeters = (v) =>
  `${v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;

let wallCounter = 0;
let openingCounter = 0;

export class WallManager {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./room.js').Room} room
   */
  constructor(scene, room) {
    this.room = room;
    this.group = new THREE.Group();
    this.group.name = 'murs-interieurs';
    scene.add(this.group);

    /** @type {Array<{id:number,a:{x:number,z:number},b:{x:number,z:number},thickness:number,openings:Array,group:THREE.Group,label:CSS2DObject}>} */
    this.walls = [];
    this.selected = null;
    this.planMode = false;
    this.preview = null; // mur fantôme pendant le dessin
  }

  /* ------------------------------ Géométrie ------------------------------ */

  length(wall) {
    return Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z);
  }

  /** Limites de position (depuis le milieu du mur) pour une ouverture de largeur donnée. */
  getOpeningLimits(wall, width) {
    const half = this.length(wall) / 2 - width / 2 - OPENING_MARGIN;
    return half <= 0 ? { min: 0, max: 0 } : { min: -half, max: half };
  }

  /* ------------------------------- Édition ------------------------------- */

  /** Crée un mur entre deux points. Renvoie null s'il est trop court. */
  add(a, b, thickness = 0.1, openings = []) {
    const wall = {
      id: ++wallCounter,
      a: { x: round(a.x), z: round(a.z) },
      b: { x: round(b.x), z: round(b.z) },
      thickness,
      openings: [],
      group: null,
      label: null,
    };
    this._clampEnds(wall);
    if (this.length(wall) < MIN_WALL_LENGTH) return null;
    for (const o of openings) this._pushOpening(wall, o);
    this.walls.push(wall);
    this._build(wall);
    return wall;
  }

  remove(wall) {
    if (!wall) return;
    if (this.selected === wall) this.select(null);
    this._dispose(wall);
    this.walls = this.walls.filter((w) => w !== wall);
  }

  clear() {
    for (const wall of [...this.walls]) this.remove(wall);
  }

  /** Change la longueur en gardant le point de départ fixe. */
  setLength(wall, length) {
    const current = this.length(wall);
    const target = Math.max(MIN_WALL_LENGTH, length);
    const k = target / current;
    wall.b = {
      x: round(wall.a.x + (wall.b.x - wall.a.x) * k),
      z: round(wall.a.z + (wall.b.z - wall.a.z) * k),
    };
    this._clampEnds(wall);
    this._clampOpenings(wall);
    this._build(wall);
  }

  setThickness(wall, thickness) {
    wall.thickness = thickness;
    this._build(wall);
  }

  /** Pivote un mur de 90° autour de son milieu. */
  rotate(wall) {
    const mx = (wall.a.x + wall.b.x) / 2;
    const mz = (wall.a.z + wall.b.z) / 2;
    const turn = (p) => ({ x: round(mx - (p.z - mz)), z: round(mz + (p.x - mx)) });
    wall.a = turn(wall.a);
    wall.b = turn(wall.b);
    this._clampEnds(wall);
    this._clampOpenings(wall);
    this._build(wall);
  }

  /**
   * Déplace un mur entier (glisser-déposer) sans que ses extrémités sortent de la pièce.
   * @param {{x:number,z:number}} origin position du milieu au début du déplacement
   * @param {{a:object,b:object}} start extrémités au début du déplacement
   */
  translate(wall, start, dx, dz) {
    const { minX, maxX, minZ, maxZ } = this.room.getBounds();
    const xs = [start.a.x, start.b.x];
    const zs = [start.a.z, start.b.z];
    dx = clamp(dx, minX - Math.min(...xs), maxX - Math.max(...xs));
    dz = clamp(dz, minZ - Math.min(...zs), maxZ - Math.max(...zs));
    wall.a = { x: round(start.a.x + dx, 0.01), z: round(start.a.z + dz, 0.01) };
    wall.b = { x: round(start.b.x + dx, 0.01), z: round(start.b.z + dz, 0.01) };
    // Pas besoin de reconstruire : on déplace simplement le groupe
    wall.group.position.set((wall.a.x + wall.b.x) / 2, 0, (wall.a.z + wall.b.z) / 2);
  }

  /** Après un redimensionnement de la pièce : extrémités ramenées à l'intérieur, hauteur mise à jour. */
  refresh() {
    for (const wall of [...this.walls]) {
      this._clampEnds(wall);
      if (this.length(wall) < MIN_WALL_LENGTH) {
        this.remove(wall);
        continue;
      }
      this._clampOpenings(wall);
      this._build(wall);
    }
  }

  /* ------------------------------ Ouvertures ----------------------------- */

  /** Ajoute une porte ou une fenêtre au milieu du mur (ou à la première place libre). */
  addOpening(wall, type) {
    const def = OPENING_TYPES[type];
    const { min, max } = this.getOpeningLimits(wall, def.width);
    if (max <= min && this.length(wall) < def.width + 2 * OPENING_MARGIN) return null;
    const fits = (c) =>
      wall.openings.every((o) => Math.abs(c - o.offset) >= (def.width + o.width) / 2 + OPENING_MARGIN);
    for (let k = 0; k * 0.05 <= max + 1e-9; k++) {
      for (const c of k === 0 ? [0] : [k * 0.05, -k * 0.05]) {
        if (c >= min - 1e-9 && c <= max + 1e-9 && fits(c)) {
          const opening = this._pushOpening(wall, { type, offset: round(c) });
          this._build(wall);
          return opening;
        }
      }
    }
    return null;
  }

  /** Déplace une ouverture le long du mur, sans chevaucher ses voisines. */
  moveOpening(wall, id, desired) {
    const o = wall.openings.find((it) => it.id === id);
    if (!o) return 0;
    let { min: lo, max: hi } = this.getOpeningLimits(wall, o.width);
    for (const other of wall.openings) {
      if (other === o) continue;
      const gap = (o.width + other.width) / 2 + OPENING_MARGIN;
      if (other.offset <= o.offset) lo = Math.max(lo, other.offset + gap);
      else hi = Math.min(hi, other.offset - gap);
    }
    if (lo <= hi) o.offset = round(clamp(desired, lo, hi));
    this._build(wall);
    return o.offset;
  }

  removeOpening(wall, id) {
    wall.openings = wall.openings.filter((o) => o.id !== id);
    this._build(wall);
  }

  _pushOpening(wall, o) {
    const def = OPENING_TYPES[o.type];
    if (!def) return null;
    const opening = {
      id: `mur-ouv-${++openingCounter}`,
      type: o.type,
      offset: Number.isFinite(o.offset) ? o.offset : 0,
      width: Number.isFinite(o.width) ? o.width : def.width,
      height: Number.isFinite(o.height) ? o.height : def.height,
      sill: Number.isFinite(o.sill) ? o.sill : def.sill,
    };
    wall.openings.push(opening);
    this._clampOpenings(wall);
    return opening;
  }

  _clampOpenings(wall) {
    for (const o of wall.openings) {
      const { min, max } = this.getOpeningLimits(wall, o.width);
      o.offset = round(clamp(o.offset, min, max));
    }
  }

  /* ------------------------------ Aimantation ---------------------------- */

  /**
   * Ajuste un point cliqué : extrémités des murs existants, faces des murs de la pièce,
   * angles multiples de 45° depuis le point précédent, puis grille de 5 cm.
   * @param {{x:number,z:number}} p point brut sur le sol
   * @param {{x:number,z:number}|null} from point de départ du mur en cours
   * @param {boolean} free true pour désactiver l'aimantation (touche Maj)
   */
  snap(p, from, free = false) {
    const { minX, maxX, minZ, maxZ } = this.room.getBounds();
    let x = clamp(p.x, minX, maxX);
    let z = clamp(p.z, minZ, maxZ);
    if (free) return { x: round(x, 0.01), z: round(z, 0.01) };

    // 1. Extrémités des murs existants et angles de la pièce
    const anchors = [
      { x: minX, z: minZ },
      { x: maxX, z: minZ },
      { x: minX, z: maxZ },
      { x: maxX, z: maxZ },
    ];
    for (const w of this.walls) anchors.push(w.a, w.b);
    let best = null;
    for (const q of anchors) {
      const d = Math.hypot(q.x - x, q.z - z);
      if (d < SNAP_DISTANCE && (!best || d < best.d)) best = { d, q };
    }
    if (best) return { x: best.q.x, z: best.q.z };

    // 2. Angles multiples de 45° et longueur arrondie à 5 cm depuis le point précédent
    if (from) {
      const dx = x - from.x;
      const dz = z - from.z;
      const angle = Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const length = round(Math.hypot(dx, dz), GRID);
      x = from.x + Math.cos(angle) * length;
      z = from.z + Math.sin(angle) * length;
    } else {
      x = round(x, GRID);
      z = round(z, GRID);
    }

    // 3. Collé aux murs de la pièce s'il en est proche
    if (Math.abs(x - minX) < SNAP_DISTANCE) x = minX;
    if (Math.abs(x - maxX) < SNAP_DISTANCE) x = maxX;
    if (Math.abs(z - minZ) < SNAP_DISTANCE) z = minZ;
    if (Math.abs(z - maxZ) < SNAP_DISTANCE) z = maxZ;
    return { x: round(clamp(x, minX, maxX)), z: round(clamp(z, minZ, maxZ)) };
  }

  /* ------------------------------- Aperçu -------------------------------- */

  /** Affiche (ou met à jour) le mur fantôme entre a et b pendant le dessin. */
  setPreview(a, b, thickness) {
    this.clearPreview();
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 0.01) return;
    const H = this.room.height;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(length + thickness, H, thickness),
      new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    mesh.position.set((a.x + b.x) / 2, H / 2, (a.z + b.z) / 2);
    mesh.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    const el = document.createElement('div');
    el.className = 'dim-label dim-label-live';
    el.textContent = formatMeters(length);
    const label = new CSS2DObject(el);
    label.position.set(0, H / 2 + 0.05, 0);
    mesh.add(label);
    this.group.add(mesh);
    this.preview = mesh;
  }

  clearPreview() {
    if (!this.preview) return;
    this.preview.clear(); // retire l'étiquette HTML
    this.group.remove(this.preview);
    disposeObject(this.preview);
    this.preview = null;
  }

  /* ------------------------------ Sélection ------------------------------ */

  /** Retrouve le mur auquel appartient un objet 3D touché par un rayon. */
  findByObject(object) {
    let current = object;
    while (current && current.userData.wallId === undefined) current = current.parent;
    if (!current) return null;
    return this.walls.find((w) => w.id === current.userData.wallId) ?? null;
  }

  select(wall) {
    if (this.selected === wall) return;
    if (this.selected) setTint(this.selected.group, false);
    this.selected = wall;
    if (wall) setTint(wall.group, true);
  }

  /** Vue de dessus : longueur de chaque mur et symboles des ouvertures. */
  setPlanMode(enabled) {
    this.planMode = enabled;
    for (const wall of this.walls) this._applyPlanMode(wall);
  }

  _applyPlanMode(wall) {
    wall.group.traverse((obj) => {
      if (obj.name === 'symbole-plan' || obj.isCSS2DObject) obj.visible = this.planMode;
    });
  }

  /* ------------------------------ Sérialisation -------------------------- */

  toJSON() {
    return this.walls.map((w) => ({
      a: [w.a.x, w.a.z],
      b: [w.b.x, w.b.z],
      thickness: w.thickness,
      openings: w.openings.map(({ type, offset, width, height, sill }) => ({
        type,
        offset,
        width,
        height,
        sill,
      })),
    }));
  }

  /* ------------------------------- Interne ------------------------------- */

  _clampEnds(wall) {
    const { minX, maxX, minZ, maxZ } = this.room.getBounds();
    for (const key of ['a', 'b']) {
      wall[key] = { x: clamp(wall[key].x, minX, maxX), z: clamp(wall[key].z, minZ, maxZ) };
    }
  }

  _dispose(wall) {
    if (!wall.group) return;
    wall.group.traverse((obj) => {
      if (obj.isCSS2DObject) obj.element.remove();
    });
    this.group.remove(wall.group);
    disposeObject(wall.group);
    wall.group = null;
  }

  /**
   * Construit le mur : segments pleins, allèges et linteaux autour des ouvertures,
   * plinthes des deux côtés. Le mur est prolongé d'une demi-épaisseur à chaque
   * extrémité pour que les angles se referment proprement.
   */
  _build(wall) {
    const wasSelected = this.selected === wall;
    this._dispose(wall);
    const H = this.room.height;
    const t = wall.thickness;
    const length = this.length(wall);
    const half = length / 2 + t / 2;

    const group = new THREE.Group();
    group.userData.wallId = wall.id;
    group.position.set((wall.a.x + wall.b.x) / 2, 0, (wall.a.z + wall.b.z) / 2);
    group.rotation.y = -Math.atan2(wall.b.z - wall.a.z, wall.b.x - wall.a.x); // axe X local = direction a → b

    const side = wallMaterial(COLORS.wall, {}, 'plaster');
    const top = wallMaterial(COLORS.wallTop);
    const materials = [side, side, top, side, side, side];
    const skirting = wallMaterial(COLORS.skirting, { roughness: 0.4 }, 'lacquer');

    const list = [...wall.openings].sort((p, q) => p.offset - q.offset);
    let cursor = -half;
    for (const o of list) {
      const x0 = o.offset - o.width / 2;
      const x1 = o.offset + o.width / 2;
      const openingTop = Math.min(o.sill + o.height, H);
      addWallBox(group, materials, cursor, x0, 0, H, t);
      addWallBox(group, materials, x0, x1, 0, o.sill, t);
      addWallBox(group, materials, x0, x1, openingTop, H, t);
      cursor = x1;
      group.add(o.type === 'door' ? buildDoor(o, t, H) : buildWindow(o, t, H));
      group.add(buildPlanSymbol(o, t, H, 1)); // les portes s'ouvrent du côté droit du sens de tracé
    }
    addWallBox(group, materials, cursor, half, 0, H, t);

    // Plinthes des deux côtés, interrompues au droit des portes
    for (const sideSign of [-1, 1]) {
      let start = -length / 2;
      for (const o of list.filter((it) => it.type === 'door')) {
        addWallBox(
          group,
          skirting,
          start,
          o.offset - o.width / 2,
          0,
          0.08,
          0.012,
          sideSign * (t / 2 + 0.006),
        );
        start = o.offset + o.width / 2;
      }
      addWallBox(group, skirting, start, length / 2, 0, 0.08, 0.012, sideSign * (t / 2 + 0.006));
    }

    // Longueur affichée en vue de dessus
    const el = document.createElement('div');
    el.className = 'dim-label dim-label-small';
    el.textContent = formatMeters(length);
    const label = new CSS2DObject(el);
    label.position.set(0, H + 0.02, 0);
    group.add(label);

    group.traverse((obj) => {
      if (obj.isMesh && obj.parent === group) obj.castShadow = true;
    });

    this.group.add(group);
    wall.group = group;
    wall.label = label;
    this._applyPlanMode(wall);
    if (wasSelected) setTint(group, true);
  }
}

/** Surbrillance bleue d'un mur sélectionné (couleur émissive). */
function setTint(group, on) {
  group.traverse((obj) => {
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of new Set(materials)) {
      if (!m.emissive) continue;
      m.emissive.setHex(on ? 0x3b82f6 : 0x000000);
      m.emissiveIntensity = on ? 0.35 : 1;
    }
  });
}
