/**
 * furniture.js — Bibliothèque de meubles et gestion des meubles placés.
 *
 * Chaque meuble est construit en code à partir de formes simples
 * (boîtes aux arêtes légèrement arrondies, cylindres) avec des dimensions réalistes en mètres.
 * Les cloisons sont gérées comme des meubles dont la longueur est réglable.
 * Convention : le modèle est centré sur son emprise au sol,
 * son « avant » est orienté vers +Z (repère local) et sa base est à y = 0.
 */
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const HIGHLIGHT_COLOR = new THREE.Color(0x3b82f6);
const HIGHLIGHT_INTENSITY = 0.45;

/* -------------------------------------------------------------------------- */
/*  Outils de modélisation                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Matériau standard (chaque meuble a ses propres matériaux pour la surbrillance).
 * `surface` indique le type de matière pour le rendu réaliste : 'wood', 'fabric', 'lacquer', 'metal'.
 */
function material(color, options = {}, surface) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...options });
  if (surface) mat.userData.surface = surface;
  return mat;
}

/**
 * Ajoute une boîte dont la base est posée à la hauteur y.
 * Les arêtes sont arrondies (rayon en mètres) : elles accrochent la lumière comme de vrais objets.
 */
function addBox(parent, mat, w, h, d, x = 0, y = 0, z = 0, radius = 0.006) {
  const r = Math.min(radius, Math.min(w, h, d) / 2 - 0.0005);
  const geometry = r > 0.001 ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Ajoute un cylindre (ou un tronc de cône) dont la base est posée à la hauteur y. */
function addCylinder(parent, mat, radiusTop, radiusBottom, h, x = 0, y = 0, z = 0, openEnded = false) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, h, 28, 1, openEnded), mat);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Libère la mémoire GPU d'un objet et de ses enfants. */
function disposeObject(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      materials.forEach((m) => m.dispose());
    }
  });
}

/* -------------------------------------------------------------------------- */
/*  Modèles                                                                   */
/* -------------------------------------------------------------------------- */

/** Lit double 160 × 200 cm, tête de lit côté -Z. */
function buildBed() {
  const g = new THREE.Group();
  const wood = material(0x8b6a4f, { roughness: 0.6 }, 'wood');
  const linen = material(0xf7f5f0, { roughness: 0.95 }, 'fabric');
  const duvet = material(0x7d93ad, { roughness: 0.95 }, 'fabric');

  for (const x of [-0.74, 0.74]) for (const z of [-0.88, 0.94]) addBox(g, wood, 0.06, 0.1, 0.06, x, 0, z);
  addBox(g, wood, 1.6, 0.2, 1.93, 0, 0.1, 0.035); // sommier
  addBox(g, linen, 1.54, 0.2, 1.88, 0, 0.3, 0.05, 0.05); // matelas
  addBox(g, duvet, 1.58, 0.05, 1.3, 0, 0.48, 0.33, 0.024); // couette
  for (const x of [-0.38, 0.38]) addBox(g, linen, 0.62, 0.12, 0.4, x, 0.5, -0.69, 0.055); // oreillers
  addBox(g, wood, 1.6, 1.0, 0.07, 0, 0, -0.965); // tête de lit
  return g;
}

/** Canapé 3 places 200 × 90 cm, dossier côté -Z. */
function buildSofa() {
  const g = new THREE.Group();
  const fabric = material(0x7f8691, { roughness: 1 }, 'fabric');
  const cushion = material(0x969daa, { roughness: 1 }, 'fabric');
  const legs = material(0x3f3f46, { roughness: 0.5 }, 'metal');

  for (const x of [-0.92, 0.92])
    for (const z of [-0.37, 0.37]) addCylinder(g, legs, 0.025, 0.02, 0.08, x, 0, z);
  addBox(g, fabric, 2.0, 0.3, 0.9, 0, 0.08, 0, 0.03); // base
  for (const x of [-0.91, 0.91]) addBox(g, fabric, 0.18, 0.3, 0.9, x, 0.38, 0, 0.06); // accoudoirs
  addBox(g, fabric, 2.0, 0.45, 0.22, 0, 0.38, -0.34, 0.06); // dossier
  const seatWidth = (2.0 - 0.36) / 3;
  for (let i = 0; i < 3; i++) {
    addBox(g, cushion, seatWidth - 0.01, 0.12, 0.66, -0.82 + seatWidth / 2 + i * seatWidth, 0.38, 0.1, 0.045); // assises
  }
  return g;
}

/** Table de salle à manger 160 × 90 cm, hauteur 75 cm. */
function buildTable() {
  const g = new THREE.Group();
  const top = material(0xc19a6b, { roughness: 0.55 }, 'wood');
  const legs = material(0xa47551, { roughness: 0.6 }, 'wood');

  addBox(g, top, 1.6, 0.04, 0.9, 0, 0.71, 0, 0.012);
  for (const x of [-0.7, 0.7]) for (const z of [-0.35, 0.35]) addBox(g, legs, 0.06, 0.71, 0.06, x, 0, z);
  return g;
}

/** Chaise 45 × 48 cm, assise à 47 cm, dossier côté -Z. */
function buildChair() {
  const g = new THREE.Group();
  const wood = material(0xa47551, { roughness: 0.6 }, 'wood');
  const seat = material(0xc8b08f, { roughness: 0.7 }, 'wood');

  for (const x of [-0.19, 0.19]) addCylinder(g, wood, 0.018, 0.016, 0.43, x, 0, 0.19); // pieds avant
  for (const x of [-0.195, 0.195]) addBox(g, wood, 0.035, 0.9, 0.035, x, 0, -0.205); // pieds arrière / montants
  addBox(g, seat, 0.45, 0.04, 0.45, 0, 0.43, 0, 0.012); // assise
  addBox(g, wood, 0.36, 0.2, 0.02, 0, 0.64, -0.205); // dossier
  return g;
}

/** Armoire 2 portes 120 × 60 cm, hauteur 200 cm, façade côté +Z. */
function buildWardrobe() {
  const g = new THREE.Group();
  const body = material(0xe6dfd3, { roughness: 0.7 }, 'lacquer');
  const doors = material(0xf1ece3, { roughness: 0.6 }, 'lacquer');
  const plinth = material(0x57534e, { roughness: 0.8 });
  const metal = material(0x9ca3af, { roughness: 0.3, metalness: 0.7 }, 'metal');

  addBox(g, plinth, 1.16, 0.05, 0.54, 0, 0, -0.02);
  addBox(g, body, 1.2, 1.95, 0.58, 0, 0.05, -0.01);
  for (const x of [-0.2975, 0.2975]) addBox(g, doors, 0.585, 1.89, 0.02, x, 0.08, 0.29);
  for (const x of [-0.04, 0.04]) addBox(g, metal, 0.02, 0.3, 0.02, x, 0.95, 0.31);
  return g;
}

/** Bureau 120 × 60 cm avec caisson à 3 tiroirs, façade côté +Z. */
function buildDesk() {
  const g = new THREE.Group();
  const top = material(0xd6c4a8, { roughness: 0.55 }, 'wood');
  const frame = material(0xf3f4f6, { roughness: 0.6 }, 'lacquer');
  const metal = material(0x9ca3af, { roughness: 0.3, metalness: 0.7 }, 'metal');

  addBox(g, top, 1.2, 0.03, 0.6, 0, 0.72, 0); // plateau
  addBox(g, frame, 0.03, 0.72, 0.56, -0.575, 0, 0); // panneau latéral gauche
  addBox(g, frame, 0.42, 0.72, 0.56, 0.37, 0, 0); // caisson
  addBox(g, frame, 0.72, 0.35, 0.02, -0.2, 0.35, -0.26); // voile de fond
  for (let i = 0; i < 3; i++) {
    const y = 0.04 + i * 0.225;
    addBox(g, top, 0.4, 0.21, 0.015, 0.37, y, 0.287); // façades de tiroirs
    addBox(g, metal, 0.12, 0.015, 0.02, 0.37, y + 0.16, 0.3); // poignées
  }
  return g;
}

/** Lampadaire 40 × 40 cm, hauteur 160 cm, avec une lumière ponctuelle. */
function buildLamp() {
  const g = new THREE.Group();
  const metal = material(0x374151, { roughness: 0.35, metalness: 0.6 }, 'metal');
  const shade = material(
    0xf5ead6,
    {
      roughness: 0.9,
      side: THREE.DoubleSide,
      emissive: 0xffd9a0,
      emissiveIntensity: 0.35,
    },
    'fabric',
  );

  addCylinder(g, metal, 0.16, 0.17, 0.03, 0, 0, 0); // socle
  addCylinder(g, metal, 0.012, 0.012, 1.32, 0, 0.03, 0); // tige
  addCylinder(g, shade, 0.12, 0.19, 0.26, 0, 1.32, 0, true); // abat-jour

  const light = new THREE.PointLight(0xffd9a0, 0.5, 3, 1.2);
  light.position.set(0, 1.4, 0);
  g.add(light);
  return g;
}

/** Épaisseur d'une cloison en plaques de plâtre (m). */
export const PARTITION_THICKNESS = 0.07;
/** Longueurs admises pour une cloison (m). */
export const PARTITION_LIMITS = { min: 0.3, max: 30 };

/**
 * Cloison : panneau pleine hauteur avec plinthes des deux côtés.
 * Le dessus est foncé, comme les murs, pour se lire comme un trait sur le plan 2D.
 */
function buildPartition({ w, d, h }) {
  const g = new THREE.Group();
  const side = material(0xf4f1eb, { roughness: 0.9 }, 'plaster');
  const top = material(0x4b5563, { roughness: 0.9 });
  const skirting = material(0xfafaf9, { roughness: 0.4 }, 'lacquer');

  const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, top, side, side, side]);
  panel.position.y = h / 2;
  panel.castShadow = true;
  panel.receiveShadow = true;
  g.add(panel);
  for (const z of [-1, 1]) addBox(g, skirting, w, 0.08, 0.012, 0, 0, z * (d / 2 + 0.006), 0.002);
  return g;
}

/**
 * Catalogue des meubles disponibles.
 * size : emprise au sol w (axe X local) × d (axe Z local) et hauteur h, en mètres.
 */
export const CATALOG = {
  lit: { label: 'Lit', size: { w: 1.6, d: 2.0, h: 1.0 }, build: buildBed },
  canape: { label: 'Canapé', size: { w: 2.0, d: 0.9, h: 0.83 }, build: buildSofa },
  table: { label: 'Table', size: { w: 1.6, d: 0.9, h: 0.75 }, build: buildTable },
  chaise: { label: 'Chaise', size: { w: 0.45, d: 0.45, h: 0.9 }, build: buildChair },
  armoire: { label: 'Armoire', size: { w: 1.2, d: 0.6, h: 2.0 }, build: buildWardrobe },
  bureau: { label: 'Bureau', size: { w: 1.2, d: 0.6, h: 0.75 }, build: buildDesk },
  lampe: { label: 'Lampe', size: { w: 0.4, d: 0.4, h: 1.6 }, build: buildLamp },
  cloison: {
    label: 'Cloison',
    size: { w: 2.0, d: PARTITION_THICKNESS, h: 2.5 },
    build: buildPartition,
    resizable: true, // longueur réglable, hauteur = hauteur de la pièce
  },
};

/* -------------------------------------------------------------------------- */
/*  Gestion des meubles placés dans la pièce                                  */
/* -------------------------------------------------------------------------- */

let furnitureCounter = 0;

export class FurnitureManager {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'meubles';
    scene.add(this.group);

    /**
     * size : dimensions propres à l'objet (identiques au catalogue, sauf pour les cloisons).
     * @type {Array<{id:number,type:string,rotation:number,size:{w:number,d:number,h:number},group:THREE.Group,model:THREE.Object3D,label:CSS2DObject}>}
     */
    this.items = [];
    this.selected = null;
    this.labelsVisible = false;

    // Boîte englobante affichée autour du meuble sélectionné (visible à travers les murs)
    this.selectionBox = new THREE.BoxHelper(undefined, 0x2563eb);
    this.selectionBox.material.depthTest = false;
    this.selectionBox.material.transparent = true;
    this.selectionBox.material.opacity = 0.9;
    this.selectionBox.renderOrder = 999;
    this.selectionBox.visible = false;
    scene.add(this.selectionBox);
  }

  /**
   * Ajoute un meuble du catalogue.
   * @param {string} type clé du catalogue
   * @param {{x?:number,z?:number,rotation?:number,length?:number}} placement position au sol,
   *   nombre de quarts de tour et, pour une cloison, sa longueur
   * @param {import('./room.js').Room} [room] si fourni, la position est contrainte à la pièce
   */
  add(type, { x = 0, z = 0, rotation = 0, length } = {}, room) {
    const def = CATALOG[type];
    if (!def) return null;

    const group = new THREE.Group();
    group.name = `meuble-${type}`;

    // Étiquette du nom, affichée en vue de dessus
    const el = document.createElement('div');
    el.className = 'furniture-label';
    el.textContent = def.label;
    const label = new CSS2DObject(el);
    label.visible = this.labelsVisible;
    group.add(label);

    const item = {
      id: ++furnitureCounter,
      type,
      rotation: ((Math.round(rotation) % 4) + 4) % 4,
      size: { ...def.size },
      group,
      model: null,
      label,
    };
    if (def.resizable) {
      item.size.w = clampLength(length ?? def.size.w);
      if (room) item.size.h = room.height;
    }
    this._buildModel(item);
    group.userData.furnitureId = item.id;
    group.rotation.y = item.rotation * (Math.PI / 2);
    this.group.add(group);
    this.items.push(item);
    this.setPosition(item, x, z, room);
    return item;
  }

  /** Supprime un meuble et libère sa mémoire. */
  remove(item) {
    if (!item) return;
    if (this.selected === item) this.select(null);
    item.group.remove(item.label); // retire aussi l'élément HTML de l'étiquette
    this.group.remove(item.group);
    disposeObject(item.group);
    this.items = this.items.filter((it) => it !== item);
  }

  clear() {
    for (const item of [...this.items]) this.remove(item);
  }

  /** Retrouve le meuble auquel appartient un objet 3D (mesh touché par le rayon). */
  findByObject(object) {
    let current = object;
    while (current && current.userData.furnitureId === undefined) current = current.parent;
    if (!current) return null;
    return this.items.find((it) => it.id === current.userData.furnitureId) ?? null;
  }

  /** Emprise au sol en tenant compte de la rotation (largeur et profondeur échangées à 90° / 270°). */
  footprint(item) {
    const { w, d } = item.size;
    return item.rotation % 2 === 0 ? { w, d } : { w: d, d: w };
  }

  /** Place un meuble en le gardant à l'intérieur de la pièce. */
  setPosition(item, x, z, room) {
    let pos = { x, z };
    if (room && CATALOG[item.type].resizable) {
      // Une cloison ne peut pas être plus longue que la pièce dans sa direction
      const available = item.rotation % 2 === 0 ? room.length : room.width;
      if (item.size.w > available) {
        item.size.w = clampLength(available);
        this._buildModel(item);
      }
    }
    if (room) {
      const { w, d } = this.footprint(item);
      pos = room.clampPosition(x, z, w, d);
    }
    item.group.position.set(Math.round(pos.x * 1000) / 1000, 0, Math.round(pos.z * 1000) / 1000);
  }

  /** Pivote un meuble de 90° (sens trigonométrique vu de dessus). */
  rotate(item, room) {
    item.rotation = (item.rotation + 1) % 4;
    item.group.rotation.y = item.rotation * (Math.PI / 2);
    this.setPosition(item, item.group.position.x, item.group.position.z, room);
  }

  /** Recontraint tous les meubles (après un redimensionnement de la pièce). */
  clampAll(room) {
    for (const item of this.items) this.setPosition(item, item.group.position.x, item.group.position.z, room);
  }

  /* ------------------------------ Cloisons ------------------------------ */

  /** Change la longueur d'une cloison et la garde dans la pièce. */
  setPartitionLength(item, length, room) {
    if (!CATALOG[item.type].resizable) return;
    item.size.w = clampLength(length);
    this._buildModel(item);
    this.setPosition(item, item.group.position.x, item.group.position.z, room);
  }

  /** Recale la hauteur des cloisons sur celle de la pièce (après un changement de hauteur). */
  updatePartitions(room) {
    for (const item of this.items) {
      if (CATALOG[item.type].resizable && item.size.h !== room.height) {
        item.size.h = room.height;
        this._buildModel(item);
      }
    }
  }

  /** (Re)construit le modèle 3D d'un objet à partir de ses dimensions. */
  _buildModel(item) {
    if (item.model) {
      item.group.remove(item.model);
      disposeObject(item.model);
    }
    item.model = CATALOG[item.type].build(item.size);
    item.group.add(item.model);
    item.label.position.set(0, item.size.h + 0.05, 0);
    if (this.selected === item) {
      setHighlight(item.group, true);
      this.update();
    }
  }

  /* ------------------------------ Placement ----------------------------- */

  /** Cherche un emplacement libre, le plus proche possible du centre de la pièce. */
  findFreeSpot(type, room) {
    const { w, d } = CATALOG[type].size;
    const step = 0.25;
    const hx = Math.max(0, room.length / 2 - w / 2);
    const hz = Math.max(0, room.width / 2 - d / 2);
    const candidates = [];
    const nx = Math.floor(hx / step);
    const nz = Math.floor(hz / step);
    for (let i = -nx; i <= nx; i++)
      for (let j = -nz; j <= nz; j++) candidates.push({ x: i * step, z: j * step });
    candidates.sort((a, b) => a.x * a.x + a.z * a.z - (b.x * b.x + b.z * b.z));
    return candidates.find((c) => !this._overlaps(c.x, c.z, w, d)) ?? { x: 0, z: 0 };
  }

  _overlaps(x, z, w, d) {
    return this.items.some((it) => {
      const f = this.footprint(it);
      return (
        Math.abs(x - it.group.position.x) < (w + f.w) / 2 && Math.abs(z - it.group.position.z) < (d + f.d) / 2
      );
    });
  }

  /* ----------------------------- Sélection ------------------------------ */

  select(item) {
    if (this.selected === item) return;
    if (this.selected) setHighlight(this.selected.group, false);
    this.selected = item;
    if (item) setHighlight(item.group, true);
    this.selectionBox.visible = Boolean(item);
    this.update();
  }

  setLabelsVisible(visible) {
    this.labelsVisible = visible;
    for (const item of this.items) item.label.visible = visible;
  }

  /** Met à jour la boîte de sélection (appelée à chaque image). */
  update() {
    if (this.selected) this.selectionBox.setFromObject(this.selected.group);
  }

  /** Données sérialisables des meubles. */
  toJSON() {
    return this.items.map((it) => ({
      type: it.type,
      x: it.group.position.x,
      z: it.group.position.z,
      rotation: it.rotation,
      ...(CATALOG[it.type].resizable ? { length: it.size.w } : {}),
    }));
  }
}

/** Active / désactive la surbrillance (teinte émissive bleue) d'un meuble. */
function setHighlight(group, on) {
  group.traverse((obj) => {
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of materials) {
      if (!m.emissive) continue;
      if (m.userData.baseEmissive === undefined) {
        m.userData.baseEmissive = m.emissive.getHex();
        m.userData.baseEmissiveIntensity = m.emissiveIntensity;
      }
      if (on) {
        m.emissive.copy(HIGHLIGHT_COLOR);
        m.emissiveIntensity = HIGHLIGHT_INTENSITY;
      } else {
        m.emissive.setHex(m.userData.baseEmissive);
        m.emissiveIntensity = m.userData.baseEmissiveIntensity;
      }
    }
  });
}

/** Borne la longueur d'une cloison (arrondie au centimètre). */
function clampLength(length) {
  const value = Number.isFinite(length) ? length : CATALOG.cloison.size.w;
  return Math.round(Math.min(PARTITION_LIMITS.max, Math.max(PARTITION_LIMITS.min, value)) * 100) / 100;
}
