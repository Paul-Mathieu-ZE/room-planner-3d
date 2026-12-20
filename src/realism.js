/**
 * realism.js — Mode « rendu réaliste ».
 *
 * Quand il est activé :
 *  - textures procédurales (parquet, bois, tissu, enduit) générées dans des <canvas>,
 *    sans aucun fichier image à télécharger ;
 *  - éclairage d'environnement (reflets) via RoomEnvironment + PMREM ;
 *  - tone mapping « Neutral » (couleurs fidèles) et ombres plus douces ;
 *  - occlusion ambiante (GTAO) en vue 3D : les coins et les contacts s'assombrissent.
 *
 * Les matériaux concernés portent une étiquette `material.userData.surface`
 * ('parquet', 'wood', 'fabric', 'plaster', 'lacquer', 'metal') posée dans room.js et furniture.js.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* -------------------------------------------------------------------------- */
/*  Textures procédurales                                                     */
/* -------------------------------------------------------------------------- */

/** Générateur pseudo-aléatoire déterministe (mêmes textures à chaque chargement). */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

/** Convertit un canvas en texture répétable. */
function toTexture(canvas, { color = true, repeat = 1, anisotropy = 1 } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = anisotropy;
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return texture;
}

/** Dessine des veines de bois (lignes ondulées) dans un rectangle. */
function drawGrain(ctx, rand, x, y, w, h, lines, alpha) {
  for (let i = 0; i < lines; i++) {
    const gy = y + rand() * h;
    const amplitude = 1 + rand() * 3;
    const frequency = 0.004 + rand() * 0.01;
    const phase = rand() * Math.PI * 2;
    ctx.strokeStyle = `rgba(70, 40, 15, ${alpha * (0.4 + rand() * 0.6)})`;
    ctx.lineWidth = 0.6 + rand() * 1.4;
    ctx.beginPath();
    for (let px = x; px <= x + w; px += 6) {
      const py = gy + Math.sin(px * frequency + phase) * amplitude;
      if (px === x) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
}

/**
 * Parquet en chêne : une texture couvre 2 m × 2 m (lames de 14 cm, longueurs variables).
 * Renvoie la couleur et une carte de relief (joints creusés).
 */
function createParquet(anisotropy) {
  const size = 1024;
  const pxPerMeter = size / 2;
  const plankWidth = Math.round(0.14 * pxPerMeter);
  const rand = random(42);
  const { canvas, ctx } = createCanvas(size);
  const { canvas: bumpCanvas, ctx: bump } = createCanvas(size);
  bump.fillStyle = '#fff';
  bump.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += plankWidth) {
    let x = -Math.round(rand() * 0.8 * pxPerMeter); // décalage des joints d'une rangée à l'autre
    while (x < size) {
      const length = Math.round((0.6 + rand() * 0.8) * pxPerMeter);
      const hue = 31 + rand() * 5;
      const light = 56 + rand() * 8;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, length, plankWidth);
      ctx.clip();
      ctx.fillStyle = `hsl(${hue}, ${30 + rand() * 8}%, ${light}%)`;
      ctx.fillRect(x, y, length, plankWidth);
      drawGrain(ctx, rand, x, y, length, plankWidth, 14, 0.18);
      ctx.restore();

      // Joints : trait sombre sur la couleur, creux sur la carte de relief
      ctx.fillStyle = 'rgba(40, 25, 10, 0.55)';
      ctx.fillRect(x, y, 2, plankWidth);
      bump.fillStyle = '#333';
      bump.fillRect(x, y, 2, plankWidth);
      x += length;
    }
    ctx.fillStyle = 'rgba(40, 25, 10, 0.55)';
    ctx.fillRect(0, y, size, 2);
    bump.fillStyle = '#333';
    bump.fillRect(0, y, size, 2);
  }
  return {
    map: toTexture(canvas, { anisotropy }),
    bumpMap: toTexture(bumpCanvas, { color: false, anisotropy }),
  };
}

/** Veinage de bois clair, multiplié par la couleur de chaque meuble. */
function createWood() {
  const size = 512;
  const rand = random(7);
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(0, 0, size, size);
  drawGrain(ctx, rand, 0, 0, size, size, 90, 0.12);
  return toTexture(canvas);
}

/** Trame de tissu (fils croisés + bruit), multipliée par la couleur. */
function createFabric() {
  const size = 256;
  const rand = random(11);
  const { canvas, ctx } = createCanvas(size);
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weave = x % 4 < 2 !== y % 4 < 2 ? 0.94 : 1;
      const v = Math.round(255 * weave * (0.9 + rand() * 0.1));
      const i = (y * size + x) * 4;
      image.data.set([v, v, v, 255], i);
    }
  }
  ctx.putImageData(image, 0, 0);
  return toTexture(canvas, { repeat: 6 });
}

/** Enduit mural : bruit très léger, servant aussi de relief. */
function createPlaster() {
  const size = 512;
  const rand = random(3);
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const shade = 238 + Math.round(rand() * 17);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.25)`;
    const r = 1 + rand() * 3;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas, { repeat: 3 });
}

/* -------------------------------------------------------------------------- */
/*  Réglages par type de surface                                              */
/* -------------------------------------------------------------------------- */

/**
 * map / bumpMap : clés des textures générées ; white : la texture porte la couleur
 * (le matériau passe en blanc) ; sinon la texture est multipliée par la couleur d'origine.
 */
const SURFACES = {
  parquet: { map: 'parquet', bumpMap: 'parquetBump', bumpScale: 1.2, roughness: 0.42, white: true },
  wood: { map: 'wood', roughness: 0.5 },
  fabric: { map: 'fabric', bumpMap: 'fabric', bumpScale: 0.8, roughness: 1 },
  plaster: { map: 'plaster', bumpMap: 'plaster', bumpScale: 0.15, roughness: 0.92 },
  lacquer: { roughness: 0.3 },
  metal: { roughness: 0.25, metalness: 0.9 },
};

/* -------------------------------------------------------------------------- */
/*  Contrôleur                                                                */
/* -------------------------------------------------------------------------- */

export class RealismController {
  /**
   * @param {object} options
   * @param {THREE.WebGLRenderer} options.renderer
   * @param {THREE.Scene} options.scene
   * @param {THREE.AmbientLight} options.ambient
   * @param {THREE.DirectionalLight} options.sun
   * @param {import('./room.js').Room} options.room
   */
  constructor({ renderer, scene, ambient, sun, room }) {
    this.renderer = renderer;
    this.scene = scene;
    this.ambient = ambient;
    this.sun = sun;
    this.room = room;
    this.enabled = false;
    this.textures = null; // générées au premier usage
    this.environment = null;
    this.composer = null;

    // Réglages du mode simple, pour pouvoir les restaurer
    this.plain = {
      ambient: ambient.intensity,
      sun: sun.intensity,
      sunColor: sun.color.getHex(),
      shadowRadius: sun.shadow.radius,
      background: scene.background.getHex(),
    };
  }

  /** Active ou désactive le rendu réaliste. */
  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    const { renderer, scene, ambient, sun } = this;

    if (this.enabled) {
      this._prepare();
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 0.95;
      scene.environment = this.environment;
      scene.environmentIntensity = 0.35;
      scene.background.setHex(0xdde2e8);
      ambient.intensity = 0.12;
      sun.intensity = 2.1;
      sun.color.setHex(0xfff1dd); // lumière du jour légèrement chaude
      sun.shadow.radius = 6;
    } else {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.toneMappingExposure = 1;
      scene.environment = null;
      scene.background.setHex(this.plain.background);
      ambient.intensity = this.plain.ambient;
      sun.intensity = this.plain.sun;
      sun.color.setHex(this.plain.sunColor);
      sun.shadow.radius = this.plain.shadowRadius;
    }
    this.sync();
  }

  /**
   * Applique (ou retire) les textures sur les matériaux étiquetés.
   * Appelée à chaque image : seuls les matériaux pas encore à jour sont modifiés
   * (meubles ajoutés, murs reconstruits…), le coût est donc négligeable.
   */
  sync() {
    this.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of materials) {
        if (m.userData.surface && m.userData.realistic !== this.enabled) this._applyMaterial(m);
      }
    });
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(width, height);
    }
  }

  /** Rendu d'une image : post-traitement (occlusion ambiante) en vue 3D réaliste. */
  render(camera) {
    if (this.enabled && camera.isPerspectiveCamera && this.composer) {
      this.renderPass.camera = camera;
      this.gtaoPass.camera = camera;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, camera);
    }
  }

  /* ------------------------------- Interne ------------------------------- */

  /** Crée textures, environnement et chaîne de post-traitement (une seule fois). */
  _prepare() {
    if (this.textures) return;
    const anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const parquet = createParquet(anisotropy);
    const fabric = createFabric();
    const plaster = createPlaster();
    this.textures = {
      parquet: parquet.map,
      parquetBump: parquet.bumpMap,
      wood: createWood(),
      fabric,
      plaster,
    };

    // Éclairage d'environnement : une pièce virtuelle éclairée sert de source de reflets
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Post-traitement : rendu HDR multi-échantillonné → occlusion ambiante → tone mapping
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.renderPass = new RenderPass(this.scene, new THREE.PerspectiveCamera());
    this.gtaoPass = new GTAOPass(this.scene, new THREE.PerspectiveCamera(), 1, 1);
    this.gtaoPass.blendIntensity = 0.85;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.35,
      distanceExponent: 1.5,
      thickness: 1,
      scale: 1.2,
      samples: 16,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      rings: 2,
      samples: 16,
    });

    // Les murs rendus semi-transparents ne doivent pas masquer l'occlusion de l'intérieur :
    // on les cache uniquement pendant le calcul de l'AO.
    const computeAO = this.gtaoPass.render.bind(this.gtaoPass);
    this.gtaoPass.render = (...args) => {
      this.room.setFadedWallsHidden(true);
      computeAO(...args);
      this.room.setFadedWallsHidden(false);
    };

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.gtaoPass);
    this.composer.addPass(new OutputPass());
    if (this.width) this.resize(this.width, this.height);
  }

  /** Bascule un matériau entre son aspect simple et son aspect réaliste. */
  _applyMaterial(m) {
    const cfg = SURFACES[m.userData.surface];
    if (!cfg) return;
    if (!m.userData.plain) {
      m.userData.plain = {
        color: m.color.getHex(),
        roughness: m.roughness,
        metalness: m.metalness,
        bumpScale: m.bumpScale,
      };
    }
    const plain = m.userData.plain;

    if (this.enabled && this.textures) {
      m.map = cfg.map ? this.textures[cfg.map] : null;
      m.bumpMap = cfg.bumpMap ? this.textures[cfg.bumpMap] : null;
      m.bumpScale = cfg.bumpScale ?? plain.bumpScale;
      m.roughness = cfg.roughness ?? plain.roughness;
      m.metalness = cfg.metalness ?? plain.metalness;
      if (cfg.white) m.color.setHex(0xffffff);
    } else {
      m.map = null;
      m.bumpMap = null;
      m.bumpScale = plain.bumpScale;
      m.roughness = plain.roughness;
      m.metalness = plain.metalness;
      m.color.setHex(plain.color);
    }
    // La surbrillance de sélection utilise la couleur émissive : elle n'est pas modifiée ici
    m.userData.realistic = this.enabled;
    m.needsUpdate = true;
  }
}
