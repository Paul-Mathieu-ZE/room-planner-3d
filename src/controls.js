/**
 * controls.js — Caméras, navigation (OrbitControls) et édition à la souris.
 *
 *  - CameraController : trois vues, chacune pilotée par ses propres OrbitControls :
 *      '3d'  : perspective en orbite autour de la pièce ;
 *      'top' : orthographique vue de dessus (plan 2D) ;
 *      'eye' : visite à hauteur d'yeux (1,60 m), comme si l'on était dans la pièce.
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
    this.mode = '3d'; // '3d', 'top' ou 'eye'
    this.domElement = domElement;
    this.keys = new Set(); // touches de déplacement enfoncées (vue visite)
    this._lastTime = performance.now();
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

    // Visite : la caméra tourne autour d'une cible placée à 1 cm devant elle,
    // ce qui revient à tourner la tête. On avance avec ZQSD / flèches / molette.
    this.eye = new THREE.PerspectiveCamera(65, 1, 0.05, 300);
    this.orbitEye = new OrbitControls(this.eye, domElement);
    Object.assign(this.orbitEye, {
      enableZoom: false,
      enablePan: false,
      enableDamping: true,
      dampingFactor: 0.12,
      rotateSpeed: -0.35, // sens inversé : on « attrape » le décor
      minPolarAngle: Math.PI * 0.12,
      maxPolarAngle: Math.PI * 0.88,
    });
    this.orbitEye.enabled = false;

    window.addEventListener('keydown', (e) => this._onKey(e, true));
    window.addEventListener('keyup', (e) => this._onKey(e, false));
    window.addEventListener('blur', () => this.keys.clear());
    domElement.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'eye') return;
        e.preventDefault();
        this._walk(-Math.sign(e.deltaY) * 0.25, 0);
      },
      { passive: false },
    );

    this.fitAll();
  }

  /** Caméra active. */
  get camera() {
    return { '3d': this.perspective, top: this.ortho, eye: this.eye }[this.mode];
  }

  /** OrbitControls actifs. */
  get controls() {
    return { '3d': this.orbit3D, top: this.orbitTop, eye: this.orbitEye }[this.mode];
  }

  /** Les trois OrbitControls (pour écouter leurs événements « change »). */
  get allControls() {
    return [this.orbit3D, this.orbitTop, this.orbitEye];
  }

  setMode(mode) {
    this.mode = ['3d', 'top', 'eye'].includes(mode) ? mode : '3d';
    this.orbit3D.enabled = this.mode === '3d';
    this.orbitTop.enabled = this.mode === 'top';
    this.orbitEye.enabled = this.mode === 'eye';
    this.keys.clear();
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
    else if (this.mode === 'top') this._fitTop();
    else this._fitEye();
  }

  /** Recadre toutes les vues. */
  fitAll() {
    this._fit3D();
    this._fitTop();
    this._fitEye();
  }

  resize(width, height) {
    this.aspect = width / Math.max(1, height);
    for (const camera of [this.perspective, this.eye]) {
      camera.aspect = this.aspect;
      camera.updateProjectionMatrix();
    }
    this._updateOrthoFrustum();
  }

  /** À appeler à chaque image (amortissement des mouvements). */
  update() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this._lastTime) / 1000);
    this._lastTime = now;
    if (this.mode === 'eye' && this.keys.size) {
      const speed = 1.4 * dt; // vitesse de marche : 1,4 m/s
      const k = this.keys;
      const forward = (k.has('forward') ? 1 : 0) - (k.has('back') ? 1 : 0);
      const right = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0);
      if (forward || right) this._walk(forward * speed, right * speed);
    }
    this.controls.update();
  }

  /** Place le visiteur côté sud de la pièce, regard vers le centre. */
  _fitEye() {
    const { width: W } = this.roomSize;
    this.eye.position.set(0, 1.6, Math.max(0, W / 2 - 0.5));
    this._lookFrom(new THREE.Vector3(0, 1.45, 0));
  }

  /** Oriente la caméra de visite vers un point (la cible reste à 1 cm devant les yeux). */
  _lookFrom(point) {
    const dir = point.clone().sub(this.eye.position);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    this.orbitEye.target.copy(this.eye.position).addScaledVector(dir.normalize(), 0.01);
    this.orbitEye.update();
  }

  /** Avance / se décale dans le plan du sol en restant dans la pièce. */
  _walk(forward, right) {
    const dir = new THREE.Vector3();
    this.eye.getWorldDirection(dir);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) return;
    dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const move = dir.multiplyScalar(forward).addScaledVector(side, right);
    const { length: L, width: W } = this.roomSize;
    const margin = 0.2;
    const next = this.eye.position.clone().add(move);
    next.x = THREE.MathUtils.clamp(next.x, -L / 2 + margin, L / 2 - margin);
    next.z = THREE.MathUtils.clamp(next.z, -W / 2 + margin, W / 2 - margin);
    const delta = next.sub(this.eye.position);
    this.eye.position.add(delta);
    this.orbitEye.target.add(delta);
    this.orbitEye.update();
    this.orbitEye.dispatchEvent({ type: 'change' });
  }

  _onKey(event, down) {
    if (event.target.closest?.('input, textarea, select')) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const map = {
      KeyW: 'forward',
      ArrowUp: 'forward',
      KeyS: 'back',
      ArrowDown: 'back',
      KeyA: 'left',
      ArrowLeft: 'left',
      KeyD: 'right',
      ArrowRight: 'right',
    };
    const action = map[event.code]; // event.code : position physique (Z/Q en AZERTY = W/A en QWERTY)
    if (!action) return;
    if (down) {
      if (this.mode !== 'eye') return;
      event.preventDefault();
      this.keys.add(action);
    } else {
      this.keys.delete(action);
    }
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
    this.enabled = true; // désactivé pendant le rendu photo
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
    if (!this.enabled || event.target !== this.domElement || event.button !== 0) return;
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
    if (this.enabled && event.pointerType === 'mouse' && event.buttons === 0) {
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
    if (event.ctrlKey || event.metaKey || event.altKey || !this.enabled) return;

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
