/**
 * photo.js — Mode « photo » : rendu photoréaliste par lancer de rayons (path tracing).
 *
 * Le path tracing simule le trajet réel de la lumière : éclairage indirect (la lumière
 * rebondit sur le sol et les murs), ombres douces exactes, reflets, lumière de la lampe…
 * L'image démarre bruitée puis s'affine à chaque image (accumulation d'échantillons).
 *
 * Il s'appuie sur three-gpu-pathtracer (WebGPU). Les bibliothèques ne sont chargées
 * qu'à la première activation (import dynamique) pour ne pas alourdir l'application.
 * Navigateurs compatibles : Chrome / Edge récents (WebGPU).
 */
import * as THREE from 'three';

/** Ciel en dégradé (texture équirectangulaire) qui éclaire la scène comme un ciel de jour. */
function createSky() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#7fa7d9'); // zénith
  gradient.addColorStop(0.47, '#e9eef3'); // horizon
  gradient.addColorStop(0.53, '#b9b4ab'); // sol
  gradient.addColorStop(1, '#8a857d');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class PhotoRenderer {
  /**
   * @param {object} options
   * @param {HTMLElement} options.container élément qui reçoit le canvas WebGPU
   * @param {THREE.Scene} options.scene
   * @param {THREE.DirectionalLight} options.sun
   * @param {THREE.AmbientLight} options.ambient
   * @param {import('./room.js').Room} options.room
   * @param {(info:{stage:string, samples:number|null, progress:number|null}) => void} [options.onProgress]
   */
  constructor({ container, scene, sun, ambient, room, onProgress = () => {} }) {
    this.container = container;
    this.scene = scene;
    this.sun = sun;
    this.ambient = ambient;
    this.room = room;
    this.onProgress = onProgress;
    this.active = false;
    this.cameraDirty = false;
    this._saved = null;
    this._capture = null;
    this.sky = null;
    this._token = 0; // invalide un démarrage en cours si l'utilisateur arrête entre-temps
  }

  /** WebGPU est-il disponible dans ce navigateur ? */
  static get supported() {
    return typeof navigator !== 'undefined' && 'gpu' in navigator;
  }

  /**
   * Démarre le rendu photo depuis la caméra donnée.
   * @throws {Error} si WebGPU n'est pas disponible
   */
  async start(camera, width, height) {
    if (this.active) return;
    const token = ++this._token;
    const cancelled = () => token !== this._token;
    if (!PhotoRenderer.supported || !(await navigator.gpu.requestAdapter())) {
      throw new Error('Le rendu photo nécessite WebGPU : utilisez Chrome ou Edge à jour.');
    }
    this.onProgress({ stage: 'loading', samples: null, progress: null });

    // Chargement à la demande (fichiers séparés dans le build)
    const [{ WebGPURenderer }, { WebGPUPathTracer }] = await Promise.all([
      import('three/webgpu'),
      import('three-gpu-pathtracer/webgpu'),
    ]);
    if (cancelled()) return;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'photo-layer';
    this.container.appendChild(this.canvas);

    this.renderer = new WebGPURenderer({ canvas: this.canvas, antialias: false });
    await this.renderer.init();
    if (cancelled()) return;
    if (!this.renderer.backend.isWebGPUBackend) {
      this._disposeRenderer();
      throw new Error("WebGPU n'a pas pu être initialisé sur cette carte graphique.");
    }
    this.renderer.setPixelRatio(1); // le coût du path tracing croît avec le nombre de pixels
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;

    const tracer = new WebGPUPathTracer(this.renderer);
    tracer.maxBounces = 8; // rebonds de lumière : 8 suffit pour un intérieur
    tracer.filterGlossyFactor = 0.5; // limite les points blancs isolés (« fireflies »)
    tracer.addEventListener('progress', (e) => {
      this.onProgress({ stage: e.stage, samples: e.samples ? e.samples.avg : null, progress: e.progress });
    });
    this.tracer = tracer;

    this.camera = camera;
    this._prepareScene(camera);
    await tracer.setScene(this.scene, camera);
    if (cancelled()) return;
    this.active = true;
  }

  /** Arrête le rendu photo et rend la scène au rendu temps réel. */
  stop() {
    this._token++;
    this.active = false;
    this.tracer?.dispose();
    this.tracer = null;
    this._disposeRenderer();
    this._restoreScene();
  }

  /** Change de caméra (passage de la vue 3D à la visite, par exemple). */
  setCamera(camera) {
    this.camera = camera;
    if (!this.tracer) return;
    this.tracer.setCamera(camera);
    this.cameraDirty = true;
  }

  /** À appeler quand la caméra bouge : l'image recommence à s'affiner. */
  cameraChanged() {
    this.cameraDirty = true;
  }

  resize(width, height) {
    this.renderer?.setSize(width, height, false);
  }

  /** Calcule un nouvel échantillon (une fois par image). */
  render() {
    if (!this.active) return;
    if (this.cameraDirty) {
      this.tracer.updateCamera();
      this.cameraDirty = false;
      this._wallCheckAt = performance.now() + 250;
    }
    // Quand la caméra s'arrête de l'autre côté de la pièce, on change les murs masqués
    if (this._wallCheckAt && performance.now() > this._wallCheckAt) {
      this._wallCheckAt = 0;
      if (this.room.setPhotoMode(true, this.camera)) this.tracer.setScene(this.scene, this.camera);
    }
    this.tracer.renderSample();
    if (this._capture) {
      // Capture dans la même image que le rendu, avant que le canvas soit présenté
      const resolve = this._capture;
      this._capture = null;
      this.canvas.toBlob(resolve, 'image/png');
    }
  }

  /** Renvoie l'image actuelle au format PNG. */
  captureImage() {
    return new Promise((resolve) => {
      this._capture = resolve;
    });
  }

  /* ------------------------------- Interne ------------------------------- */

  /** Ajuste la scène pour le lancer de rayons, en mémorisant l'état à restaurer. */
  _prepareScene(camera) {
    const { scene, sun, ambient } = this;
    this.sky ??= createSky();
    this._saved = {
      environment: scene.environment,
      environmentIntensity: scene.environmentIntensity,
      sunIntensity: sun.intensity,
      ambientIntensity: ambient.intensity,
    };
    scene.environment = this.sky; // le ciel éclaire la pièce (lumière indirecte réaliste)
    scene.environmentIntensity = 1;
    sun.intensity = 3;
    ambient.intensity = 0; // inutile : la lumière indirecte est calculée
    this.room.setPhotoMode(true, camera); // masque le quadrillage et les murs côté caméra
  }

  _restoreScene() {
    if (!this._saved) return;
    const { scene, sun, ambient } = this;
    scene.environment = this._saved.environment;
    scene.environmentIntensity = this._saved.environmentIntensity;
    sun.intensity = this._saved.sunIntensity;
    ambient.intensity = this._saved.ambientIntensity;
    this.room.setPhotoMode(false);
    this._saved = null;
  }

  _disposeRenderer() {
    this.renderer?.dispose();
    this.renderer = null;
    this.canvas?.remove();
    this.canvas = null;
  }
}
