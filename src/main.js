/**
 * main.js — Point d'entrée : scène, rendu, éclairage, boucle d'animation
 * et liaison entre les modules (pièce, meubles, contrôles, interface, sauvegarde).
 */
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import './style.css';
import { Room, WALLS, OPENING_TYPES, ROOM_LIMITS } from './room.js';
import { FurnitureManager, CATALOG } from './furniture.js';
import { WallManager, WALL_TYPES } from './walls.js';
import { CameraController, InteractionController } from './controls.js';
import { UI } from './ui.js';
import { RealismController } from './realism.js';
import { PhotoRenderer } from './photo.js';
import { exportPlanPNG, downloadBlob, slugify } from './export.js';
import {
  PLAN_VERSION,
  createAutoSaver,
  loadFromLocalStorage,
  exportPlanToFile,
  readPlanFromFile,
  validatePlan,
  savePreference,
  loadPreference,
} from './storage.js';

/* -------------------------------------------------------------------------- */
/*  Plans par défaut                                                          */
/* -------------------------------------------------------------------------- */

/** Chambre d'exemple affichée au tout premier lancement. */
const EXAMPLE_PLAN = {
  version: PLAN_VERSION,
  room: { name: 'Chambre', length: 5, width: 4, height: 2.5 },
  openings: [
    { type: 'window', wall: 'nord', offset: 1.0 },
    { type: 'door', wall: 'ouest', offset: 1.2 },
  ],
  furniture: [
    { type: 'lit', x: -1.45, z: -1.0, rotation: 0 },
    { type: 'lampe', x: -0.35, z: -1.75, rotation: 0 },
    { type: 'bureau', x: 1.0, z: -1.7, rotation: 0 },
    { type: 'chaise', x: 1.0, z: -1.15, rotation: 2 },
    { type: 'armoire', x: 2.2, z: 0.9, rotation: 3 },
  ],
};

/** Plan vide utilisé par « Nouveau plan vide ». */
const EMPTY_PLAN = {
  version: PLAN_VERSION,
  room: { length: 5, width: 4, height: 2.5 },
  openings: [],
  furniture: [],
};

/* -------------------------------------------------------------------------- */
/*  Rendu                                                                     */
/* -------------------------------------------------------------------------- */

const viewport = document.getElementById('viewport');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
viewport.prepend(renderer.domElement);

// Calque HTML pour les cotes et les noms des meubles (vue de dessus)
const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'label-layer';
viewport.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeef0f3);

/* ------------------------------- Éclairage -------------------------------- */

const ambient = new THREE.AmbientLight(0xffffff, 1.1);
scene.add(ambient);

const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 3;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

/** Adapte la position du soleil et le cadre de l'ombre à la taille de la pièce. */
function fitSunToRoom() {
  const { length, width, height } = room.getDimensions();
  const extent = Math.max(length, width) / 2 + 1.5;
  sun.position.set(extent * 0.8, height + extent * 2.5, extent * 0.6);
  sun.target.position.set(0, 0, 0);
  Object.assign(sun.shadow.camera, {
    left: -extent,
    right: extent,
    top: extent,
    bottom: -extent,
    near: 0.1,
    far: height + extent * 4,
  });
  sun.shadow.camera.updateProjectionMatrix();
}

// Grand sol extérieur discret pour ancrer la pièce visuellement
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({ color: 0xe2e5ea, roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.01; // pas d'ombres à l'extérieur : les murs n'en projettent pas
scene.add(ground);

/* -------------------------------------------------------------------------- */
/*  Modules                                                                   */
/* -------------------------------------------------------------------------- */

const room = new Room(scene);
const furniture = new FurnitureManager(scene);
const walls = new WallManager(scene, room);
const cameras = new CameraController(renderer.domElement);
const realism = new RealismController({ renderer, scene, ambient, sun, room });
const photo = new PhotoRenderer({
  container: viewport,
  scene,
  sun,
  ambient,
  room,
  onProgress: ({ stage, samples }) => {
    const text = {
      loading: 'Chargement du moteur de rendu…',
      building: 'Préparation de la scène…',
      compiling: 'Compilation des shaders (10 à 30 s la première fois)…',
      denoising: 'Débruitage…',
    }[stage];
    ui.setPhotoState({
      active: true,
      text:
        text ??
        `Calcul en cours : ${Math.round(samples ?? 0)} échantillons par pixel. L'image s'affine tant que la caméra ne bouge pas.`,
    });
  },
});
let photoStarting = false;

/** Plan courant, prêt à être sérialisé. */
function buildPlan() {
  return {
    version: PLAN_VERSION,
    room: { name: room.name, ...room.getDimensions() },
    openings: room.openingsToJSON(),
    walls: walls.toJSON(),
    furniture: furniture.toJSON(),
  };
}

const autosave = createAutoSaver(buildPlan, (ok) => {
  const time = new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  ui.setSaveStatus(
    ok ? `Sauvegardé automatiquement à ${time}` : 'Sauvegarde locale indisponible dans ce navigateur',
  );
});

const ui = new UI({
  catalog: CATALOG,
  walls: WALLS,
  openingTypes: OPENING_TYPES,
  roomLimits: ROOM_LIMITS,
  wallTypes: WALL_TYPES,
  wallManager: walls,
  handlers: {
    onRoomChange(partial) {
      stopPhoto();
      room.setDimensions({ ...room.getDimensions(), ...partial });
      afterRoomGeometryChange();
      autosave.schedule();
    },
    onAddFurniture(type) {
      stopPhoto();
      const spot = furniture.findFreeSpot(type, room);
      const item = furniture.add(type, spot, room);
      interaction.select(item);
      autosave.schedule();
    },
    onRotate: () => interaction.rotateSelected(),
    onDelete: () => interaction.deleteSelected(),
    onRenameRoom(name) {
      room.setName(name);
      autosave.schedule();
    },
    onSetView(mode) {
      if (mode === 'top') stopPhoto();
      if (mode !== 'top') interaction.stopDrawing(); // le path tracing n'a de sens qu'en perspective
      cameras.setMode(mode);
      applyViewMode();
      if (photo.active) photo.setCamera(cameras.camera);
    },
    onRecenter: () => cameras.fit(),
    onTogglePhoto() {
      if (photo.active || photoStarting) stopPhoto();
      else startPhoto();
    },
    onFurnitureSize(key, value, keepRatio) {
      stopPhoto();
      const item = furniture.selected;
      if (!item) return;
      let size = { [key]: value };
      if (keepRatio) {
        // Proportions conservées : les trois dimensions suivent le même facteur
        const k = value / item.size[key];
        size = { w: item.size.w * k, d: item.size.d * k, h: item.size.h * k };
      }
      furniture.setSize(item, size, room);
      ui.setSelection(item);
      autosave.schedule();
    },
    onFurnitureSizeReset() {
      stopPhoto();
      if (!furniture.selected) return;
      furniture.resetSize(furniture.selected, room);
      ui.setSelection(furniture.selected);
      autosave.schedule();
    },
    onToggleDrawing(thickness) {
      if (interaction.drawing) {
        interaction.stopDrawing();
        return;
      }
      stopPhoto();
      if (cameras.mode !== 'top') {
        // Le dessin se fait le plus facilement sur le plan 2D
        cameras.setMode('top');
        applyViewMode();
      }
      interaction.startDrawing(thickness);
    },
    onDrawingThickness: (thickness) => interaction.setDrawingThickness(thickness),
    onWallLength(length) {
      stopPhoto();
      if (!walls.selected) return;
      walls.setLength(walls.selected, length);
      ui.setSelection(walls.selected);
      autosave.schedule();
    },
    onWallThickness(thickness) {
      stopPhoto();
      if (!walls.selected) return;
      walls.setThickness(walls.selected, thickness);
      ui.setSelection(walls.selected);
      autosave.schedule();
    },
    onWallAddOpening(type) {
      stopPhoto();
      const wall = walls.selected;
      if (!wall) return;
      if (!walls.addOpening(wall, type)) {
        ui.toast('Pas assez de place sur ce mur.', 'error');
        return;
      }
      ui.renderWallOpenings(wall);
      autosave.schedule();
    },
    onWallMoveOpening(id, offset) {
      stopPhoto();
      const applied = walls.moveOpening(walls.selected, id, offset);
      autosave.schedule();
      return applied;
    },
    onWallRemoveOpening(id) {
      stopPhoto();
      walls.removeOpening(walls.selected, id);
      ui.renderWallOpenings(walls.selected);
      autosave.schedule();
    },
    onExportPlan() {
      exportPlanPNG(room, furniture, walls).then(() => ui.toast('Plan 2D exporté en PNG.', 'success'));
    },
    async onExportView() {
      const blob = photo.active ? await photo.captureImage() : await captureView();
      const name = { '3d': 'vue-3d', top: 'vue-dessus', eye: 'vue-interieure' }[cameras.mode];
      downloadBlob(blob, `${name}-${slugify(room.name)}${photo.active ? '-photo' : ''}.png`);
      ui.toast('Image exportée en PNG.', 'success');
    },
    onToggleRealistic(enabled) {
      stopPhoto();
      realism.setEnabled(enabled);
      savePreference('realistic', enabled);
    },
    onAddOpening(type, wall) {
      stopPhoto();
      const opening = room.addOpening(type, wall);
      if (!opening) {
        ui.toast(`Pas assez de place sur le mur ${WALLS[wall].label}.`, 'error');
        return;
      }
      ui.renderOpenings(room);
      autosave.schedule();
    },
    onMoveOpening(id, offset) {
      stopPhoto();
      const applied = room.moveOpening(id, offset);
      autosave.schedule();
      return applied;
    },
    onRemoveOpening(id) {
      stopPhoto();
      room.removeOpening(id);
      ui.renderOpenings(room);
      autosave.schedule();
    },
    onExport() {
      exportPlanToFile(buildPlan());
      ui.toast('Plan exporté en JSON.', 'success');
    },
    async onImport(file) {
      stopPhoto();
      try {
        applyPlan(await readPlanFromFile(file));
        autosave.schedule();
        ui.toast('Plan importé.', 'success');
      } catch (error) {
        ui.toast(error.message, 'error');
      }
    },
    onReset() {
      stopPhoto();
      if (!window.confirm('Créer un nouveau plan vide ? Le plan actuel sera remplacé.')) return;
      applyPlan(validatePlan(EMPTY_PLAN));
      autosave.schedule();
      ui.toast('Nouveau plan créé.');
    },
  },
});

const interaction = new InteractionController({
  domElement: renderer.domElement,
  container: viewport,
  cameras,
  furniture,
  walls,
  room,
  onSelect: (target) => ui.setSelection(target),
  onChange: () => {
    stopPhoto();
    autosave.schedule();
  },
  onDrawingChange: (drawing) => ui.setDrawing(drawing),
});

/* -------------------------------------------------------------------------- */
/*  Synchronisation                                                           */
/* -------------------------------------------------------------------------- */

/** À appeler après tout changement de dimensions de la pièce. */
function afterRoomGeometryChange() {
  walls.refresh(); // murs intérieurs : hauteur et extrémités suivent la pièce
  furniture.clampAll(room);
  cameras.setRoomSize(room.getDimensions());
  fitSunToRoom();
  ui.setRoomDimensions(room.getDimensions());
  ui.setRoomName(room.name);
  ui.renderOpenings(room);
  ui.setSelection(interaction.selected);
}

/** Affiche les cotes, les symboles de plan et les noms des meubles uniquement en vue de dessus. */
function applyViewMode() {
  const top = cameras.mode === 'top';
  room.setPlanMode(top);
  walls.setPlanMode(top);
  room.setEyeMode(cameras.mode === 'eye');
  furniture.setLabelsVisible(top);
  ui.setViewMode(cameras.mode);
}

/** Remplace entièrement le plan courant (chargement, import, réinitialisation). */
function applyPlan(plan) {
  interaction.select(null);
  room.setName(plan.room.name);
  room.setDimensions(plan.room);
  room.setOpenings(plan.openings);
  furniture.clear();
  walls.clear();
  for (const f of plan.furniture) furniture.add(f.type, f, room);
  for (const w of plan.walls) walls.add(w.a, w.b, w.thickness, w.openings);
  afterRoomGeometryChange();
  cameras.fitAll();
}

/* -------------------------------------------------------------------------- */
/*  Rendu photo et capture d'image                                            */
/* -------------------------------------------------------------------------- */

async function startPhoto() {
  interaction.stopDrawing();
  if (cameras.mode === 'top') {
    cameras.setMode('3d');
    applyViewMode();
  }
  interaction.select(null);
  interaction.enabled = false; // pas d'édition pendant le calcul
  if (!realism.enabled) {
    // Les textures du rendu réaliste servent aussi au path tracing
    realism.setEnabled(true);
    ui.setRealistic(true);
    savePreference('realistic', true);
  }
  realism.sync();
  photoStarting = true;
  ui.setPhotoState({ active: true, text: 'Chargement du moteur de rendu…' });
  try {
    await photo.start(cameras.camera, viewport.clientWidth, viewport.clientHeight);
  } catch (error) {
    stopPhoto();
    ui.toast(error.message, 'error');
  } finally {
    photoStarting = false;
  }
}

function stopPhoto() {
  if (!photo.active && !photoStarting) return;
  photo.stop();
  photoStarting = false;
  interaction.enabled = true;
  ui.setPhotoState({ active: false });
}

// L'image photo recommence à s'affiner dès que la caméra bouge
for (const controls of cameras.allControls) controls.addEventListener('change', () => photo.cameraChanged());

/** Capture de la vue temps réel : faite juste après le rendu de l'image suivante. */
let pendingCapture = null;
function captureView() {
  return new Promise((resolve) => {
    pendingCapture = resolve;
  });
}

/* -------------------------------------------------------------------------- */
/*  Redimensionnement et boucle d'animation                                   */
/* -------------------------------------------------------------------------- */

function resize() {
  const { clientWidth: w, clientHeight: h } = viewport;
  if (!w || !h) return;
  renderer.setSize(w, h);
  labelRenderer.setSize(w, h);
  cameras.resize(w, h);
  realism.resize(w, h);
  photo.resize(w, h);
}
new ResizeObserver(resize).observe(viewport);
resize();

function render() {
  cameras.update();
  if (photo.active) {
    photo.render();
    return;
  }
  room.updateWallTransparency(cameras.camera, cameras.mode === '3d');
  furniture.update();
  realism.sync(); // textures des meubles ou murs créés depuis l'image précédente
  realism.render(cameras.camera);
  labelRenderer.render(scene, cameras.camera);
  if (pendingCapture) {
    // Lecture du canvas dans la même tâche que le rendu (sinon l'image est vide)
    renderer.domElement.toBlob(pendingCapture, 'image/png');
    pendingCapture = null;
  }
}

/* -------------------------------------------------------------------------- */
/*  Démarrage                                                                 */
/* -------------------------------------------------------------------------- */

const saved = loadFromLocalStorage();
applyPlan(saved ?? validatePlan(EXAMPLE_PLAN));
applyViewMode();
const realistic = loadPreference('realistic', false) === true;
realism.setEnabled(realistic);
ui.setRealistic(realistic);
if (saved) ui.toast('Plan restauré depuis la sauvegarde automatique.');

renderer.setAnimationLoop(render);

// Accès aux objets depuis la console du navigateur, en développement uniquement
if (import.meta.env.DEV) {
  window.roomPlanner = {
    THREE,
    scene,
    room,
    furniture,
    cameras,
    interaction,
    renderer,
    realism,
    photo,
    walls,
    render,
    buildPlan,
  };
}
