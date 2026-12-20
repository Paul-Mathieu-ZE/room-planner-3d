/**
 * controls.js — Caméras, navigation (OrbitControls) et édition à la souris.
 *
 *  - CameraController : caméra perspective (vue 3D) et orthographique (plan 2D),
 *    chacune pilotée par ses propres OrbitControls.
 *  - InteractionController : sélection par clic (raycasting), glisser-déposer
 *    sur le sol, rotation (R), suppression (Suppr) et désélection (Échap).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* -------------------------------------------------------------------------- */
/*  Caméras et navigation                                                     */
/* -------------------------------------------------------------------------- */

export class CameraController {
  /** @param {HTMLElement} domElement canvas du renderer */
  constructor(domElement) {
    this.mode = '3d'; // '3d' ou 'top'
    this.aspect = 1;
    this.roomSize = { length: 5, width: 4, height: 2.5 };

    // Vue 3D : perspective + orbite autour du centre de la pièce
    this.perspective = new THREE.PerspectiveCamera(50, 1, 0.05, 300);
    this.orbit3D = new OrbitControls(this.perspective, domElement);
    Object.assign(this.orbit3D, {
      enableDamping: true,
      dampingFactor: 0.08,
      maxPolarAngle: Math.PI / 2 - 0.03, // empêche de passer sous le sol
      minDistance: 1,
      maxDistance: 80,
      screenSpacePanning: false, // déplacement parallèle au sol
    });

    // Vue de dessus : caméra orthographique, sans rotation
    this.ortho = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 300);
    this.orbitTop = new OrbitControls(this.ortho, domElement);
    Object.assign(this.orbitTop, {
      enableRotate: false,
      enableDamping: true,
      dampingFactor: 0.08,
      screenSpacePanning: true,
      zoomToCursor: true,
      minZoom: 0.3,
      maxZoom: 10,
    });
    this.orbitTop.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.orbitTop.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    this.orbitTop.enabled = false;

    this.fitAll();
  }

  /** Caméra active. */
  get camera() {
    return this.mode === '3d' ? this.perspective : this.ortho;
  }

  /** OrbitControls actifs. */
  get controls() {
    return this.mode === '3d' ? this.orbit3D : this.orbitTop;
  }

  setMode(mode) {
    this.mode = mode === 'top' ? 'top' : '3d';
    this.orbit3D.enabled = this.mode === '3d';
    this.orbitTop.enabled = this.mode === 'top';
  }

  toggleMode() {
    this.setMode(this.mode === '3d' ? 'top' : '3d');
    return this.mode;
  }

  /** Bloque la navigation pendant le déplacement d'un meuble. */
  lock(locked) {
    this.controls.enabled = !locked;
  }

  /** Mémorise la taille de la pièce (cadrage du plan 2D). */
  setRoomSize(size) {
    this.roomSize = { ...size };
    this._updateOrthoFrustum();
  }

  /** Recadre la vue active sur la pièce. */
  fit() {
    if (this.mode === '3d') this._fit3D();
    else this._fitTop();
  }

  /** Recadre les deux vues. */
  fitAll() {
    this._fit3D();
    this._fitTop();
  }

  resize(width, height) {
    this.aspect = width / Math.max(1, height);
    this.perspective.aspect = this.aspect;
    this.perspective.updateProjectionMatrix();
    this._updateOrthoFrustum();
  }

  /** À appeler à chaque image (amortissement des mouvements). */
  update() {
    this.controls.update();
  }

  /** Place la caméra 3D en vue plongeante depuis l'angle sud-est. */
  _fit3D() {
    const { length: L, width: W, height: H } = this.roomSize;
    const target = new THREE.Vector3(0, Math.min(1, H / 3), 0);
    const radius = Math.sqrt(L * L + W * W + H * H) / 2;
    const vFov = THREE.MathUtils.degToRad(this.perspective.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.aspect);
    const distance = (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 0.95;
    const direction = new THREE.Vector3(0.75, 0.95, 1).normalize();
    this.perspective.position.copy(target).addScaledVector(direction, distance);
    this.orbit3D.target.copy(target);
    this.orbit3D.update();
  }

  /** Place la caméra orthographique au-dessus de la pièce, nord en haut de l'écran. */
  _fitTop() {
    this.ortho.zoom = 1;
    this.ortho.position.set(0, 50, 0.001);
    this.ortho.updateProjectionMatrix();
    this.orbitTop.target.set(0, 0, 0);
    this.orbitTop.update();
  }

  /** Ajuste le cadre de la caméra orthographique pour que toute la pièce soit visible. */
  _updateOrthoFrustum() {
    const { length: L, width: W } = this.roomSize;
    const margin = 1.2;
    const halfH = Math.max(W / 2 + margin, (L / 2 + margin) / this.aspect);
    const halfW = halfH * this.aspect;
    Object.assign(this.ortho, { left: -halfW, right: halfW, top: halfH, bottom: -halfH });
    this.ortho.updateProjectionMatrix();
  }
}

/* -------------------------------------------------------------------------- */
/*  Édition : sélection, glisser-déposer, raccourcis clavier                  */
/* -------------------------------------------------------------------------- */

export class InteractionController {
  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.domElement canvas du renderer
   * @param {HTMLElement} options.container parent du canvas
   * @param {CameraController} options.cameras
   * @param {import('./furniture.js').FurnitureManager} options.furniture
   * @param {import('./room.js').Room} options.room
   * @param {(item:object|null)=>void} [options.onSelect] appelé quand la sélection change
   * @param {()=>void} [options.onChange] appelé quand le plan est modifié
   */
  constructor({ domElement, container, cameras, furniture, room, onSelect = () => {}, onChange = () => {} }) {
    this.domElement = domElement;
    this.cameras = cameras;
    this.furniture = furniture;
    this.room = room;
    this.onSelect = onSelect;
    this.onChange = onChange;

    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); // plan du sol y = 0
    this._hit = new THREE.Vector3();
    this._drag = null; // déplacement en cours
    this._down = null; // clic dans le vide (pour désélectionner)

    // Écoute en phase de capture sur le conteneur : on intercepte le clic
    // AVANT les OrbitControls (attachés au canvas) pour pouvoir les bloquer.
    container.addEventListener('pointerdown', (e) => this._onPointerDown(e), { capture: true });
    domElement.addEventListener('pointermove', (e) => this._onPointerMove(e));
    domElement.addEventListener('pointerup', (e) => this._onPointerUp(e));
    domElement.addEventListener('pointercancel', (e) => this._onPointerUp(e));
    window.addEventListener('keydown', (e) => this._onKeyDown(e));
  }

  get selected() {
    return this.furniture.selected;
  }

  select(item) {
    this.furniture.select(item);
    this.onSelect(item);
  }

  /** Pivote le meuble sélectionné de 90°. */
  rotateSelected() {
    const item = this.selected;
    if (!item) return;
    this.furniture.rotate(item, this.room);
    this.onSelect(item);
    this.onChange();
  }

  /** Supprime le meuble sélectionné. */
  deleteSelected() {
    const item = this.selected;
    if (!item) return;
    this.select(null);
    this.furniture.remove(item);
    this.onChange();
  }

  /* ------------------------------ Raycasting ----------------------------- */

  /** Convertit la position de la souris en coordonnées normalisées (-1 → 1) et prépare le rayon. */
  _setRay(event) {
    const rect = this.domElement.getBoundingClientRect();
    this._pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this._raycaster.setFromCamera(this._pointer, this.cameras.camera);
  }

  /** Meuble situé sous le curseur, ou null. */
  _pickFurniture(event) {
    this._setRay(event);
    const hits = this._raycaster.intersectObjects(this.furniture.group.children, true);
    for (const hit of hits) {
      const item = this.furniture.findByObject(hit.object);
      if (item) return item;
    }
    return null;
  }

  /** Point du sol (y = 0) situé sous le curseur, ou null. */
  _floorPoint(event) {
    this._setRay(event);
    return this._raycaster.ray.intersectPlane(this._floor, this._hit);
  }

  /* ------------------------------ Événements ----------------------------- */

  _onPointerDown(event) {
    if (event.target !== this.domElement || event.button !== 0) return;
    const item = this._pickFurniture(event);

    if (!item) {
      // Clic dans le vide : on désélectionnera au relâchement si la souris n'a pas bougé
      this._down = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
      return;
    }

    // Clic sur un meuble : sélection + début du glisser-déposer
    event.stopPropagation(); // les OrbitControls ne reçoivent pas ce clic
    this.select(item);
    const p = this._floorPoint(event);
    this._drag = {
      item,
      pointerId: event.pointerId,
      offsetX: p ? item.group.position.x - p.x : 0,
      offsetZ: p ? item.group.position.z - p.z : 0,
      moved: false,
    };
    this.cameras.lock(true);
    this.domElement.setPointerCapture(event.pointerId);
    this.domElement.style.cursor = 'grabbing';
  }

  _onPointerMove(event) {
    if (this._drag && event.pointerId === this._drag.pointerId) {
      const p = this._floorPoint(event);
      if (!p) return;
      const { item, offsetX, offsetZ } = this._drag;
      this.furniture.setPosition(item, p.x + offsetX, p.z + offsetZ, this.room);
      this._drag.moved = true;
      return;
    }
    // Survol à la souris : curseur « main » au-dessus d'un meuble
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      this.domElement.style.cursor = this._pickFurniture(event) ? 'pointer' : '';
    }
  }

  _onPointerUp(event) {
    if (this._drag && event.pointerId === this._drag.pointerId) {
      const { moved } = this._drag;
      this._drag = null;
      if (this.domElement.hasPointerCapture(event.pointerId))
        this.domElement.releasePointerCapture(event.pointerId);
      this.cameras.lock(false);
      this.domElement.style.cursor = 'pointer';
      if (moved) this.onChange();
      return;
    }
    if (this._down && event.pointerId === this._down.pointerId) {
      const distance = Math.hypot(event.clientX - this._down.x, event.clientY - this._down.y);
      if (distance < 5) this.select(null); // simple clic (pas une rotation de caméra)
      this._down = null;
    }
  }

  _onKeyDown(event) {
    // Pas de raccourci pendant la saisie dans un champ
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    switch (event.key) {
      case 'r':
      case 'R':
        if (this.selected) {
          event.preventDefault();
          this.rotateSelected();
        }
        break;
      case 'Delete':
      case 'Backspace': // touche « supprimer » des claviers Mac
        if (this.selected) {
          event.preventDefault();
          this.deleteSelected();
        }
        break;
      case 'Escape':
        this.select(null);
        break;
      default:
    }
  }
}
