/**
 * room.js — Génération de la pièce : sol, murs, portes, fenêtres et cotes.
 *
 * Repère utilisé dans toute l'application :
 *  - X : longueur de la pièce (ouest → est)
 *  - Z : largeur de la pièce (nord → sud)
 *  - Y : hauteur (le sol est à y = 0)
 * La pièce est centrée sur l'origine. Les dimensions saisies sont des
 * dimensions intérieures : les murs sont construits à l'extérieur.
 */
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

/** Épaisseur des murs (m). */
export const WALL_THICKNESS = 0.1;

/** Bornes admises pour les dimensions de la pièce (m). */
export const ROOM_LIMITS = {
  length: { min: 1.5, max: 30 },
  width: { min: 1.5, max: 30 },
  height: { min: 2.2, max: 5 },
};

/** Murs disponibles. Le nord est en haut du plan 2D. */
export const WALLS = {
  nord: { label: 'Nord' },
  sud: { label: 'Sud' },
  est: { label: 'Est' },
  ouest: { label: 'Ouest' },
};

/** Types d'ouvertures et leurs dimensions standard (m). */
export const OPENING_TYPES = {
  door: { label: 'Porte', width: 0.9, height: 2.04, sill: 0 },
  window: { label: 'Fenêtre', width: 1.2, height: 1.15, sill: 0.9 },
};

/** Espace minimal entre une ouverture et un angle ou une autre ouverture (m). */
export const OPENING_MARGIN = 0.05;

/** Opacité appliquée aux murs situés entre la caméra et l'intérieur de la pièce. */
const WALL_FADE = 0.15;

export const COLORS = {
  floor: 0xd9c5a3,
  wall: 0xf4f1eb,
  wallTop: 0x4b5563,
  skirting: 0xfafaf9,
  grid: 0x5b4a33,
  doorFrame: 0xe7e5e4,
  doorLeaf: 0xb08968,
  metal: 0x9ca3af,
  windowFrame: 0xfafafa,
  glass: 0xa5d3f0,
};

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Formate une longueur en mètres à la française : 5 → « 5,00 m ». */
const formatMeters = (v) =>
  `${v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;

let openingCounter = 0;
const newOpeningId = () => `ouv-${Date.now().toString(36)}-${(openingCounter++).toString(36)}`;

/** Libère la mémoire GPU (géométries et matériaux) d'un objet et de ses enfants. */
export function disposeObject(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      materials.forEach((m) => m.dispose());
    }
  });
}

/**
 * Crée un matériau standard en mémorisant son opacité de base (utile pour la transparence des murs).
 * `surface` indique le type de matière pour le rendu réaliste (voir realism.js).
 */
export function wallMaterial(color, options = {}, surface) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...options });
  mat.userData.baseOpacity = mat.opacity;
  if (surface) mat.userData.surface = surface;
  return mat;
}

/** Ajoute une boîte dans le repère local d'un mur (x le long du mur, y vers le haut, z dans l'épaisseur). */
export function addWallBox(parent, materials, x0, x1, y0, y1, depth, z = 0) {
  if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return null;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, depth), materials);
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/* -------------------------------------------------------------------------- */
/*  Modèles de porte et de fenêtre (dans le repère local du mur)              */
/* -------------------------------------------------------------------------- */

/** Porte : cadre (2 montants + traverse), vantail et poignées des deux côtés. */
export function buildDoor(o, thickness, wallHeight) {
  const g = new THREE.Group();
  const frameMat = wallMaterial(COLORS.doorFrame, { roughness: 0.6 }, 'lacquer');
  const leafMat = wallMaterial(COLORS.doorLeaf, { roughness: 0.55 }, 'wood');
  const metalMat = wallMaterial(COLORS.metal, { roughness: 0.3, metalness: 0.7 }, 'metal');

  const x0 = o.offset - o.width / 2;
  const x1 = o.offset + o.width / 2;
  const top = Math.min(o.sill + o.height, wallHeight);
  const frame = 0.05;
  const depth = thickness + 0.02;

  addWallBox(g, frameMat, x0, x0 + frame, 0, top, depth);
  addWallBox(g, frameMat, x1 - frame, x1, 0, top, depth);
  addWallBox(g, frameMat, x0, x1, top - frame, top, depth);
  addWallBox(g, leafMat, x0 + frame, x1 - frame, 0.01, top - frame, 0.04);

  // Poignées de chaque côté du vantail
  for (const side of [-1, 1]) {
    addWallBox(g, metalMat, x1 - 0.2, x1 - 0.08, 1.0, 1.025, 0.02, side * 0.035);
  }
  return g;
}

/** Fenêtre : cadre, vitre, meneau central et appui. */
export function buildWindow(o, thickness, wallHeight) {
  const g = new THREE.Group();
  const frameMat = wallMaterial(COLORS.windowFrame, { roughness: 0.5 }, 'lacquer');
  const glassMat = wallMaterial(COLORS.glass, {
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });

  const x0 = o.offset - o.width / 2;
  const x1 = o.offset + o.width / 2;
  const y0 = o.sill;
  const y1 = Math.min(o.sill + o.height, wallHeight);
  const frame = 0.05;
  const depth = thickness * 0.6;

  addWallBox(g, frameMat, x0, x0 + frame, y0, y1, depth);
  addWallBox(g, frameMat, x1 - frame, x1, y0, y1, depth);
  addWallBox(g, frameMat, x0, x1, y0, y0 + frame, depth);
  addWallBox(g, frameMat, x0, x1, y1 - frame, y1, depth);
  addWallBox(g, frameMat, o.offset - 0.02, o.offset + 0.02, y0, y1, depth); // meneau
  addWallBox(g, glassMat, x0 + frame, x1 - frame, y0 + frame, y1 - frame, 0.01);
  addWallBox(g, frameMat, x0 - 0.05, x1 + 0.05, y0 - 0.03, y0, thickness + 0.08); // appui
  return g;
}

/**
 * Symbole d'ouverture pour le plan 2D (visible uniquement en vue de dessus) :
 * le dessus du mur est « ouvert » et on dessine le débattement de la porte
 * ou le vitrage de la fenêtre, comme sur un plan d'architecte.
 * @param {number} interior 1 ou -1 : sens de l'intérieur de la pièce selon l'axe z local du mur
 */
export function buildPlanSymbol(o, thickness, wallHeight, interior) {
  const g = new THREE.Group();
  g.name = 'symbole-plan';
  const y = wallHeight + 0.01;
  const x0 = o.offset - o.width / 2;
  const x1 = o.offset + o.width / 2;
  const lineMat = new THREE.LineBasicMaterial({ color: 0x374151 });

  // Bouchon qui masque le dessus du mur au droit de l'ouverture
  const cap = new THREE.Mesh(
    new THREE.PlaneGeometry(o.width, thickness),
    new THREE.MeshBasicMaterial({ color: o.type === 'door' ? 0xffffff : 0xd4ebfa }),
  );
  cap.rotation.x = -Math.PI / 2;
  cap.position.set(o.offset, y, 0);
  g.add(cap);

  const segments = [];
  if (o.type === 'door') {
    // Vantail ouvert à 90° (charnière en x0, côté intérieur) et arc de débattement
    const face = (interior * thickness) / 2;
    const r = o.width - 0.05;
    segments.push(x0, y, face, x0, y, face + interior * r);
    const arc = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * (Math.PI / 2);
      arc.push(new THREE.Vector3(x0 + r * Math.sin(a), y, face + interior * r * Math.cos(a)));
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(arc), lineMat));
  } else {
    // Fenêtre : deux traits pour le vitrage et les tableaux de part et d'autre
    for (const z of [-thickness / 6, thickness / 6]) segments.push(x0, y, z, x1, y, z);
    for (const x of [x0, x1]) segments.push(x, y, -thickness / 2, x, y, thickness / 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3));
  g.add(new THREE.LineSegments(geo, lineMat));
  return g;
}

/* -------------------------------------------------------------------------- */
/*  Classe Room                                                               */
/* -------------------------------------------------------------------------- */

export class Room {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.name = 'Pièce';
    this.length = 5;
    this.width = 4;
    this.height = 2.5;
    /** @type {Array<{id:string,type:string,wall:string,offset:number,width:number,height:number,sill:number}>} */
    this.openings = [];

    this.group = new THREE.Group();
    this.group.name = 'piece';
    scene.add(this.group);

    this.walls = {}; // nom du mur → { group, transparent }
    this.labels = []; // cotes affichées en vue de dessus
    this.planSymbols = []; // symboles des portes et fenêtres en vue de dessus
    this.planMode = false;
    this.photoMode = false;
    this.eyeMode = false; // plafond visible uniquement en visite
    this.grid = null;
    this._tmp = new THREE.Vector3();

    this.build();
  }

  /* ----------------------------- Dimensions ------------------------------ */

  /** Nom de la pièce (affiché sur le plan et dans les exports). */
  setName(name) {
    this.name =
      String(name ?? '')
        .trim()
        .slice(0, 40) || 'Pièce';
    this._updateNameLabel();
  }

  getDimensions() {
    return { length: this.length, width: this.width, height: this.height };
  }

  /** Modifie les dimensions (valeurs bornées) et reconstruit la pièce. */
  setDimensions({ length = this.length, width = this.width, height = this.height } = {}) {
    const safe = (v, key, fallback) =>
      Number.isFinite(Number(v)) ? clamp(Number(v), ROOM_LIMITS[key].min, ROOM_LIMITS[key].max) : fallback;
    this.length = safe(length, 'length', this.length);
    this.width = safe(width, 'width', this.width);
    this.height = safe(height, 'height', this.height);
    this._clampOpenings();
    this.build();
  }

  /** Bornes intérieures de la pièce dans le plan XZ. */
  getBounds() {
    return { minX: -this.length / 2, maxX: this.length / 2, minZ: -this.width / 2, maxZ: this.width / 2 };
  }

  /**
   * Contraint la position d'un objet d'emprise w × d (m) à l'intérieur de la pièce.
   * Si l'objet est plus grand que la pièce, il est centré.
   */
  clampPosition(x, z, w, d) {
    const hx = Math.max(0, this.length / 2 - w / 2);
    const hz = Math.max(0, this.width / 2 - d / 2);
    return { x: clamp(x, -hx, hx), z: clamp(z, -hz, hz) };
  }

  /* ------------------------------ Ouvertures ----------------------------- */

  /** Longueur intérieure d'un mur : nord/sud → longueur, est/ouest → largeur. */
  wallSpan(wall) {
    return wall === 'nord' || wall === 'sud' ? this.length : this.width;
  }

  /**
   * Position du centre d'une ouverture le long de son mur, bornée par les angles.
   * L'offset est mesuré depuis le milieu du mur : coordonnée X pour nord/sud, Z pour est/ouest.
   */
  getOpeningLimits(o) {
    const half = this.wallSpan(o.wall) / 2 - o.width / 2 - OPENING_MARGIN;
    return half <= 0 ? { min: 0, max: 0 } : { min: -half, max: half };
  }

  /** Ajoute une porte ou une fenêtre sur un mur. Renvoie null s'il n'y a pas la place. */
  addOpening(type, wall) {
    const def = OPENING_TYPES[type];
    if (!def || !WALLS[wall]) return null;
    const offset = this._findFreeOffset(wall, def.width);
    if (offset === null) return null;
    const opening = {
      id: newOpeningId(),
      type,
      wall,
      offset,
      width: def.width,
      height: def.height,
      sill: def.sill,
    };
    this.openings.push(opening);
    this._rebuildWall(wall);
    return opening;
  }

  /**
   * Déplace une ouverture le long de son mur sans sortir du mur
   * ni chevaucher ses voisines. Renvoie la position réellement appliquée.
   */
  moveOpening(id, desired) {
    const o = this.openings.find((it) => it.id === id);
    if (!o) return 0;
    let { min: lo, max: hi } = this.getOpeningLimits(o);
    for (const other of this.openings) {
      if (other === o || other.wall !== o.wall) continue;
      const gap = (o.width + other.width) / 2 + OPENING_MARGIN;
      if (other.offset <= o.offset) lo = Math.max(lo, other.offset + gap);
      else hi = Math.min(hi, other.offset - gap);
    }
    if (lo <= hi) o.offset = Math.round(clamp(desired, lo, hi) * 1000) / 1000;
    this._rebuildWall(o.wall);
    return o.offset;
  }

  removeOpening(id) {
    const o = this.openings.find((it) => it.id === id);
    if (!o) return;
    this.openings = this.openings.filter((it) => it !== o);
    this._rebuildWall(o.wall);
  }

  /** Remplace toutes les ouvertures (import / chargement d'un plan). */
  setOpenings(list = []) {
    this.openings = list
      .filter((o) => OPENING_TYPES[o.type] && WALLS[o.wall])
      .map((o) => {
        const def = OPENING_TYPES[o.type];
        return {
          id: newOpeningId(),
          type: o.type,
          wall: o.wall,
          offset: Number.isFinite(o.offset) ? o.offset : 0,
          width: Number.isFinite(o.width) ? o.width : def.width,
          height: Number.isFinite(o.height) ? o.height : def.height,
          sill: Number.isFinite(o.sill) ? o.sill : def.sill,
        };
      });
    this._clampOpenings();
    this.build();
  }

  /** Données sérialisables des ouvertures (sans identifiant). */
  openingsToJSON() {
    return this.openings.map(({ type, wall, offset, width, height, sill }) => ({
      type,
      wall,
      offset,
      width,
      height,
      sill,
    }));
  }

  _clampOpenings() {
    for (const o of this.openings) {
      const { min, max } = this.getOpeningLimits(o);
      o.offset = Math.round(clamp(o.offset, min, max) * 1000) / 1000;
    }
  }

  /** Cherche la position libre la plus proche du milieu du mur. */
  _findFreeOffset(wall, width) {
    const half = this.wallSpan(wall) / 2 - width / 2 - OPENING_MARGIN;
    if (half < 0) return null;
    const others = this.openings.filter((o) => o.wall === wall);
    const fits = (c) => others.every((o) => Math.abs(c - o.offset) >= (width + o.width) / 2 + OPENING_MARGIN);
    const step = 0.05;
    for (let k = 0; k * step <= half + 1e-9; k++) {
      for (const c of k === 0 ? [0] : [k * step, -k * step]) {
        if (Math.abs(c) <= half + 1e-9 && fits(c)) return Math.round(c * 1000) / 1000;
      }
    }
    // Dernier essai : collé contre les angles
    for (const c of [half, -half]) if (fits(c)) return Math.round(c * 1000) / 1000;
    return null;
  }

  /* ------------------------------ Construction --------------------------- */

  /** Reconstruit toute la pièce : sol, quadrillage, 4 murs et cotes. */
  build() {
    this._clear();
    const L = this.length;
    const W = this.width;

    // Sol : coordonnées de texture en mètres / 2 (une texture de parquet couvre 2 m × 2 m)
    const floorGeometry = new THREE.PlaneGeometry(L, W);
    const uv = floorGeometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * L) / 2, (uv.getY(i) * W) / 2);
    const floorMaterial = new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 0.85 });
    floorMaterial.userData.surface = 'parquet';
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'sol';
    this.group.add(floor);

    // Quadrillage discret tous les 50 cm, limité à la pièce
    const points = [];
    const step = 0.5;
    for (let x = -L / 2 + step; x < L / 2 - 1e-6; x += step) points.push(x, 0, -W / 2, x, 0, W / 2);
    for (let z = -W / 2 + step; z < W / 2 - 1e-6; z += step) points.push(-L / 2, 0, z, L / 2, 0, z);
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const grid = new THREE.LineSegments(
      gridGeo,
      new THREE.LineBasicMaterial({
        color: COLORS.grid,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
      }),
    );
    grid.position.y = 0.002;
    grid.name = 'quadrillage';
    grid.visible = !this.photoMode;
    this.group.add(grid);
    this.grid = grid;

    // Plafond : affiché seulement en visite (vue à hauteur d'yeux)
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(L + 2 * WALL_THICKNESS, W + 2 * WALL_THICKNESS),
      // Légère émission pour imiter la lumière renvoyée par le sol (le soleil ne l'éclaire pas
      // en temps réel). Coupée en mode photo, où la lumière indirecte est réellement calculée.
      new THREE.MeshStandardMaterial({
        color: 0xfbfaf8,
        roughness: 0.95,
        emissive: 0xffffff,
        emissiveIntensity: 0.55,
      }),
    );
    ceiling.rotation.x = Math.PI / 2; // face visible tournée vers le bas
    ceiling.position.y = this.height;
    ceiling.receiveShadow = true;
    ceiling.visible = this.eyeMode;
    ceiling.name = 'plafond';
    this.group.add(ceiling);
    this.ceiling = ceiling;

    // Murs
    for (const name of Object.keys(WALLS)) this._createWall(name);

    // Cotes (visibles uniquement en vue de dessus)
    const t = WALL_THICKNESS;
    this._addLabel(formatMeters(L), 0, -W / 2 - t - 0.35, false);
    this._addLabel(formatMeters(W), -L / 2 - t - 0.35, 0, true);
    this.nameLabel = this._addLabel('', 0, 0, false, 'room-label');
    this._updateNameLabel();
  }

  _updateNameLabel() {
    if (!this.nameLabel) return;
    const surface = (this.length * this.width).toLocaleString('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    this.nameLabel.element.innerHTML = '';
    const strong = document.createElement('strong');
    strong.textContent = this.name;
    this.nameLabel.element.append(strong, document.createTextNode(`${surface} m²`));
  }

  /** Supprime et libère tous les objets de la pièce. */
  _clear() {
    for (const child of [...this.group.children]) {
      this.group.remove(child); // déclenche aussi la suppression des étiquettes HTML
      disposeObject(child);
    }
    this.walls = {};
    this.labels = [];
    this.planSymbols = [];
  }

  /**
   * Position, orientation et normale extérieure de chaque mur.
   * interior : sens (+1 / -1) de l'intérieur de la pièce selon l'axe z local du mur.
   */
  _wallSpec(name) {
    const L = this.length;
    const W = this.width;
    const t = WALL_THICKNESS;
    switch (name) {
      case 'nord':
        return {
          position: new THREE.Vector3(0, 0, -W / 2 - t / 2),
          rotationY: 0,
          span: L + 2 * t,
          normal: new THREE.Vector3(0, 0, -1),
          interior: 1,
        };
      case 'sud':
        return {
          position: new THREE.Vector3(0, 0, W / 2 + t / 2),
          rotationY: 0,
          span: L + 2 * t,
          normal: new THREE.Vector3(0, 0, 1),
          interior: -1,
        };
      case 'est':
        // Rotation de -90° : l'axe X local du mur correspond à l'axe Z du monde
        return {
          position: new THREE.Vector3(L / 2 + t / 2, 0, 0),
          rotationY: -Math.PI / 2,
          span: W,
          normal: new THREE.Vector3(1, 0, 0),
          interior: 1,
        };
      default:
        return {
          position: new THREE.Vector3(-L / 2 - t / 2, 0, 0),
          rotationY: -Math.PI / 2,
          span: W,
          normal: new THREE.Vector3(-1, 0, 0),
          interior: -1,
        };
    }
  }

  /**
   * Construit un mur sous forme de segments de boîtes autour des ouvertures :
   * pleine hauteur entre les ouvertures, allège sous les fenêtres, linteau au-dessus.
   */
  _createWall(name) {
    const spec = this._wallSpec(name);
    const H = this.height;
    const t = WALL_THICKNESS;

    const group = new THREE.Group();
    group.name = `mur-${name}`;
    group.position.copy(spec.position);
    group.rotation.y = spec.rotationY;

    // Faces : +x, -x, +y (dessus, foncé comme une coupe de plan), -y, +z, -z
    const side = wallMaterial(COLORS.wall, {}, 'plaster');
    const top = wallMaterial(COLORS.wallTop);
    const materials = [side, side, top, side, side, side];

    const half = spec.span / 2;
    const list = this.openings.filter((o) => o.wall === name).sort((a, b) => a.offset - b.offset);
    let cursor = -half;
    for (const o of list) {
      const x0 = Math.max(o.offset - o.width / 2, -half);
      const x1 = Math.min(o.offset + o.width / 2, half);
      if (x1 <= cursor) continue; // ouverture entièrement recouverte par la précédente
      const start = Math.max(x0, cursor);
      const openingTop = Math.min(o.sill + o.height, H);
      addWallBox(group, materials, cursor, start, 0, H, t); // trumeau pleine hauteur
      addWallBox(group, materials, start, x1, 0, o.sill, t); // allège
      addWallBox(group, materials, start, x1, openingTop, H, t); // linteau
      cursor = x1;
      group.add(o.type === 'door' ? buildDoor(o, t, H) : buildWindow(o, t, H));

      const symbol = buildPlanSymbol(o, t, H, spec.interior);
      symbol.visible = this.planMode;
      group.add(symbol);
      this.planSymbols.push(symbol);
    }
    addWallBox(group, materials, cursor, half, 0, H, t);

    // Plinthes côté intérieur (interrompues au droit des portes)
    const skirting = wallMaterial(COLORS.skirting, { roughness: 0.4 }, 'lacquer');
    const inner = this.wallSpan(name) / 2;
    const z = spec.interior * (t / 2 + 0.006);
    let start = -inner;
    for (const o of list.filter((it) => it.type === 'door')) {
      addWallBox(group, skirting, start, Math.max(start, o.offset - o.width / 2), 0, 0.08, 0.012, z);
      start = Math.max(start, o.offset + o.width / 2);
    }
    addWallBox(group, skirting, start, inner, 0, 0.08, 0.012, z);

    this.group.add(group);
    this.walls[name] = {
      group,
      transparent: false,
      center: new THREE.Vector3(spec.position.x, H / 2, spec.position.z),
      normal: spec.normal,
    };
  }

  /** Reconstruit un seul mur (après ajout / déplacement / suppression d'une ouverture). */
  _rebuildWall(name) {
    const old = this.walls[name];
    const wasTransparent = old?.transparent ?? false;
    if (old) {
      this.group.remove(old.group);
      disposeObject(old.group);
      this.planSymbols = this.planSymbols.filter((symbol) => symbol.parent !== old.group);
    }
    this._createWall(name);
    if (wasTransparent) this._setWallTransparent(name, true);
  }

  _addLabel(text, x, z, vertical, className = 'dim-label') {
    const el = document.createElement('div');
    el.className = className;
    el.textContent = text;
    const label = new CSS2DObject(el);
    label.position.set(x, 0, z);
    if (vertical) label.rotation2D = Math.PI / 2; // texte lu de bas en haut
    label.visible = this.planMode;
    this.group.add(label);
    this.labels.push(label);
    return label;
  }

  /** Affiche (vue de dessus) ou masque (vue 3D) les cotes et les symboles de plan. */
  setPlanMode(enabled) {
    this.planMode = enabled;
    for (const label of this.labels) label.visible = enabled;
    for (const symbol of this.planSymbols) symbol.visible = enabled;
  }

  /* ---------------------------- Transparence ----------------------------- */

  /**
   * Mode photo (path tracing) : pas de transparence possible, on masque donc complètement
   * les murs situés entre la caméra et la pièce, ainsi que le quadrillage.
   * @returns {boolean} true si l'ensemble des murs masqués a changé
   */
  setPhotoMode(enabled, camera) {
    this.photoMode = enabled;
    if (this.grid) this.grid.visible = !enabled;
    if (this.ceiling) this.ceiling.material.emissiveIntensity = enabled ? 0 : 0.55;
    let changed = false;
    for (const wall of Object.values(this.walls)) {
      let visible = true;
      if (enabled && camera) {
        this._tmp.copy(camera.position).sub(wall.center);
        visible = this._tmp.dot(wall.normal) <= 0;
      }
      if (wall.group.visible !== visible) changed = true;
      wall.group.visible = visible;
    }
    return changed;
  }

  /** Visite : on affiche le plafond pour se sentir vraiment dans la pièce. */
  setEyeMode(enabled) {
    this.eyeMode = enabled;
    if (this.ceiling) this.ceiling.visible = enabled;
  }

  /** Masque temporairement les murs semi-transparents (calcul de l'occlusion ambiante). */
  setFadedWallsHidden(hidden) {
    for (const wall of Object.values(this.walls)) {
      if (wall.transparent) wall.group.visible = !hidden;
    }
  }

  /**
   * Rend semi-transparents les murs situés entre la caméra et la pièce
   * (la caméra est du côté extérieur du mur). Appelée à chaque image.
   */
  updateWallTransparency(camera, enabled = true) {
    for (const [name, wall] of Object.entries(this.walls)) {
      let transparent = false;
      if (enabled) {
        this._tmp.copy(camera.position).sub(wall.center);
        transparent = this._tmp.dot(wall.normal) > 0;
      }
      if (transparent !== wall.transparent) this._setWallTransparent(name, transparent);
    }
  }

  _setWallTransparent(name, transparent) {
    const wall = this.walls[name];
    wall.transparent = transparent;
    const done = new Set();
    wall.group.traverse((obj) => {
      if (!obj.isMesh) return;
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of materials) {
        if (done.has(m)) continue;
        done.add(m);
        const base = m.userData.baseOpacity ?? 1;
        m.opacity = transparent ? base * WALL_FADE : base;
        m.transparent = transparent || base < 1;
        m.depthWrite = !m.transparent;
        m.needsUpdate = true;
      }
    });
  }
}
