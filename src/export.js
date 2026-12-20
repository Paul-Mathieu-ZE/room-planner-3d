/**
 * export.js — Exports image du projet.
 *
 *  - drawPlan / exportPlanPNG : plan 2D vu de dessus, dessiné comme un plan d'architecte
 *    (murs pochés en noir, portes avec arc d'ouverture, fenêtres en double trait,
 *    mobilier symbolisé, cotes, nom et surface de la pièce, nord, échelle graphique).
 *  - downloadBlob : téléchargement d'un fichier généré (utilisé aussi pour la vue à hauteur d'yeux).
 */
import { WALL_THICKNESS } from './room.js';
import { CATALOG } from './furniture.js';

const INK = '#262626';
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

const fmt = (v, digits = 2) =>
  v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Nom de fichier sûr à partir d'un texte libre (« Chambre d'ami » → « chambre-d-ami »). */
export function slugify(text) {
  return (
    String(text)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'piece'
  );
}

/** Télécharge un Blob sous le nom donné. */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* -------------------------------------------------------------------------- */
/*  Symboles du mobilier (dessinés dans le repère local du meuble, en mètres)  */
/* -------------------------------------------------------------------------- */

function strokeRect(ctx, x, z, w, d, fill) {
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, z, w, d);
  }
  ctx.strokeRect(x, z, w, d);
}

function line(ctx, x0, z0, x1, z1) {
  ctx.beginPath();
  ctx.moveTo(x0, z0);
  ctx.lineTo(x1, z1);
  ctx.stroke();
}

/** Détails propres à chaque meuble (le contour est déjà tracé). */
const SYMBOLS = {
  lit(ctx, { w, d }) {
    strokeRect(ctx, -w / 2, -d / 2, w, 0.07, '#d4d4d4'); // tête de lit
    for (const x of [-0.38, 0.38]) strokeRect(ctx, x - 0.31, -d / 2 + 0.11, 0.62, 0.4); // oreillers
    line(ctx, -w / 2, -0.32, w / 2, -0.32); // retour de couette
    line(ctx, -w / 2, -0.32, -w / 2 + 0.25, -0.02);
  },
  canape(ctx, { w, d }) {
    strokeRect(ctx, -w / 2, -d / 2, w, 0.22, '#e5e5e5'); // dossier
    for (const x of [-w / 2, w / 2 - 0.18]) strokeRect(ctx, x, -d / 2, 0.18, d, '#e5e5e5'); // accoudoirs
    const seat = (w - 0.36) / 3;
    for (let i = 1; i < 3; i++)
      line(ctx, -w / 2 + 0.18 + i * seat, -d / 2 + 0.22, -w / 2 + 0.18 + i * seat, d / 2);
  },
  table(ctx, { w, d }) {
    strokeRect(ctx, -w / 2 + 0.05, -d / 2 + 0.05, w - 0.1, d - 0.1);
  },
  chaise(ctx, { w, d }) {
    strokeRect(ctx, -w / 2, -d / 2, w, 0.05, '#d4d4d4'); // dossier
  },
  armoire(ctx, { w, d }) {
    line(ctx, -w / 2, d / 2 - 0.03, w / 2, d / 2 - 0.03); // façade
    line(ctx, 0, -d / 2, 0, d / 2); // séparation des portes
    line(ctx, -w / 2, -d / 2, w / 2, d / 2 - 0.03); // diagonales (convention d'armoire)
    line(ctx, w / 2, -d / 2, -w / 2, d / 2 - 0.03);
  },
  bureau(ctx, { w, d }) {
    strokeRect(ctx, w / 2 - 0.43, -d / 2 + 0.02, 0.42, d - 0.04, '#eeeeee'); // caisson
  },
  lampe(ctx) {
    ctx.beginPath();
    ctx.arc(0, 0, 0.19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 0.12, 0, Math.PI * 2);
    ctx.stroke();
    line(ctx, -0.19, 0, 0.19, 0);
    line(ctx, 0, -0.19, 0, 0.19);
  },
};

/* -------------------------------------------------------------------------- */
/*  Plan 2D                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Dessine le plan dans un canvas.
 * @param {import('./room.js').Room} room
 * @param {import('./furniture.js').FurnitureManager} furniture
 * @param {import('./walls.js').WallManager} walls
 * @param {{maxSize?: number}} [options] taille maximale du dessin en pixels
 * @returns {HTMLCanvasElement}
 */
export function drawPlan(room, furniture, walls, { maxSize = 2400 } = {}) {
  const L = room.length;
  const W = room.width;
  const t = WALL_THICKNESS;
  const margin = 1.3; // espace autour de la pièce pour les cotes (m)

  const scale = Math.min(260, maxSize / (L + 2 * margin), maxSize / (W + 2 * margin)); // pixels par mètre
  const px = (v) => v / scale; // une longueur en pixels exprimée en mètres
  const titleHeight = 150;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((L + 2 * margin) * scale);
  canvas.height = Math.round((W + 2 * margin) * scale) + titleHeight;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Repère en mètres : origine au centre de la pièce, x vers la droite, z vers le bas (nord en haut)
  ctx.save();
  ctx.translate((L / 2 + margin) * scale, (W / 2 + margin) * scale);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;

  // Sol
  ctx.fillStyle = '#faf9f7';
  ctx.fillRect(-L / 2, -W / 2, L, W);

  // Murs pochés (contour extérieur moins contour intérieur)
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.rect(-L / 2 - t, -W / 2 - t, L + 2 * t, W + 2 * t);
  ctx.rect(-L / 2, -W / 2, L, W);
  ctx.fill('evenodd');

  // Ouvertures
  for (const o of room.openings) drawOpening(ctx, o, room, t, px);

  // Mobilier
  for (const item of furniture.items) {
    const { x, z } = item.group.position;
    const { w, d } = item.size;
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate((-item.rotation * Math.PI) / 2); // rotation autour de Y ⇔ rotation inverse dans le plan
    // Symbole dessiné aux dimensions du catalogue puis étiré aux dimensions réelles du meuble
    const base = CATALOG[item.type].size;
    const sx = w / base.w;
    const sz = d / base.d;
    ctx.scale(sx, sz);
    const thin = 1 / Math.max(sx, sz);
    ctx.lineWidth = px(1.6) * thin;
    ctx.strokeStyle = '#4a4a4a';
    if (item.type === 'lampe') {
      SYMBOLS.lampe(ctx);
    } else {
      strokeRect(ctx, -base.w / 2, -base.d / 2, base.w, base.d, '#ffffff');
      ctx.lineWidth = px(1) * thin;
      SYMBOLS[item.type]?.(ctx, base);
    }
    ctx.restore();
  }

  // Murs intérieurs, par-dessus le mobilier (dessinés dans leur repère : x le long du mur)
  for (const wall of walls.walls) drawInnerWall(ctx, wall, walls.length(wall), px);

  // Noms des meubles (texte toujours horizontal)
  ctx.fillStyle = '#6b6b6b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${px(Math.max(11, scale * 0.085))}px ${FONT}`;
  for (const item of furniture.items) {
    const text = CATALOG[item.type].label;
    const tx = item.group.position.x;
    const tz = item.group.position.z + (item.type === 'lampe' ? 0.3 : 0);
    const tw = ctx.measureText(text).width + px(8);
    const th = px(Math.max(11, scale * 0.085)) * 1.4;
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; // fond blanc pour rester lisible sur les symboles
    ctx.fillRect(tx - tw / 2, tz - th / 2, tw, th);
    ctx.fillStyle = '#6b6b6b';
    ctx.fillText(text, tx, tz);
  }

  // Nom et surface de la pièce
  const nameSize = px(Math.max(14, scale * 0.14));
  ctx.font = `600 ${nameSize}px ${FONT}`;
  const label = room.name;
  const area = `${fmt(L * W)} m²`;
  const boxW = Math.max(ctx.measureText(label).width, ctx.measureText(area).width) + px(20);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-boxW / 2, -nameSize * 1.35, boxW, nameSize * 2.7);
  ctx.fillStyle = INK;
  ctx.fillText(label, 0, -nameSize * 0.6);
  ctx.font = `${nameSize * 0.8}px ${FONT}`;
  ctx.fillText(area, 0, nameSize * 0.65);

  // Cotes intérieures
  ctx.lineWidth = px(1);
  ctx.strokeStyle = INK;
  ctx.font = `${px(Math.max(12, scale * 0.1))}px ${FONT}`;
  drawDimension(ctx, -L / 2, -W / 2 - t - 0.45, L / 2, -W / 2 - t - 0.45, `${fmt(L)} m`, px, -W / 2 - t);
  drawDimension(ctx, -L / 2 - t - 0.45, -W / 2, -L / 2 - t - 0.45, W / 2, `${fmt(W)} m`, px, -L / 2 - t);

  // Flèche du nord
  const nx = L / 2 + t + 0.6;
  const nz = -W / 2 - t - 0.55;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(nx, nz - 0.3);
  ctx.lineTo(nx + 0.12, nz + 0.12);
  ctx.lineTo(nx, nz + 0.04);
  ctx.lineTo(nx - 0.12, nz + 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.font = `600 ${px(Math.max(12, scale * 0.11))}px ${FONT}`;
  ctx.fillText('N', nx, nz + 0.3);
  ctx.restore();

  drawTitleBlock(ctx, canvas, room, scale, titleHeight);
  return canvas;
}

/** Ouverture : on « ouvre » le mur puis on dessine la fenêtre ou la porte. */
function drawOpening(ctx, o, room, t, px) {
  const L = room.length;
  const W = room.width;
  // Axe du mur, position de la face intérieure et sens vers l'extérieur
  const spec = {
    nord: { axis: 'x', face: -W / 2, out: -1 },
    sud: { axis: 'x', face: W / 2, out: 1 },
    est: { axis: 'z', face: L / 2, out: 1 },
    ouest: { axis: 'z', face: -L / 2, out: -1 },
  }[o.wall];
  const P = (along, across) => (spec.axis === 'x' ? [along, across] : [across, along]);
  const a0 = o.offset - o.width / 2;
  const a1 = o.offset + o.width / 2;
  const outer = spec.face + spec.out * t;

  // Trou dans le mur
  const [x0, z0] = P(a0, Math.min(spec.face, outer));
  const [x1, z1] = P(a1, Math.max(spec.face, outer));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.min(x0, x1), Math.min(z0, z1), Math.abs(x1 - x0), Math.abs(z1 - z0));

  ctx.strokeStyle = INK;
  const seg = (u0, v0, u1, v1) => {
    ctx.beginPath();
    ctx.moveTo(...P(u0, v0));
    ctx.lineTo(...P(u1, v1));
    ctx.stroke();
  };

  if (o.type === 'window') {
    ctx.lineWidth = px(1.2);
    seg(a0, spec.face, a0, outer); // tableaux
    seg(a1, spec.face, a1, outer);
    for (const k of [0.35, 0.65]) seg(a0, spec.face + spec.out * t * k, a1, spec.face + spec.out * t * k); // vitrage
    ctx.lineWidth = px(2);
    seg(a0 - 0.05, outer + spec.out * 0.02, a1 + 0.05, outer + spec.out * 0.02); // appui extérieur
  } else {
    // Porte : vantail ouvert à 90° vers l'intérieur et arc de débattement
    const r = o.width - 0.05;
    ctx.lineWidth = px(2.2);
    seg(a0, spec.face, a0, spec.face - spec.out * r);
    ctx.lineWidth = px(1);
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * (Math.PI / 2);
      const point = P(a0 + r * Math.sin(a), spec.face - spec.out * r * Math.cos(a));
      if (i === 0) ctx.moveTo(...point);
      else ctx.lineTo(...point);
    }
    ctx.stroke();
  }
}

/** Mur intérieur : poché noir, ouvertures, porte avec arc côté droit du sens de tracé. */
function drawInnerWall(ctx, wall, length, px) {
  const t = wall.thickness;
  const half = length / 2 + t / 2;
  ctx.save();
  ctx.translate((wall.a.x + wall.b.x) / 2, (wall.a.z + wall.b.z) / 2);
  ctx.rotate(Math.atan2(wall.b.z - wall.a.z, wall.b.x - wall.a.x));
  ctx.fillStyle = INK;
  ctx.fillRect(-half, -t / 2, 2 * half, t);
  ctx.strokeStyle = INK;
  for (const o of wall.openings) {
    const a0 = o.offset - o.width / 2;
    const a1 = o.offset + o.width / 2;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(a0, -t / 2 - px(1), o.width, t + px(2));
    if (o.type === 'window') {
      ctx.lineWidth = px(1.2);
      for (const z of [-t / 6, t / 6]) line(ctx, a0, z, a1, z);
      line(ctx, a0, -t / 2, a0, t / 2);
      line(ctx, a1, -t / 2, a1, t / 2);
    } else {
      // Même convention que la 3D : vantail du côté +z local, charnière en a0
      const r = o.width - 0.05;
      ctx.lineWidth = px(2.2);
      line(ctx, a0, t / 2, a0, t / 2 + r);
      ctx.lineWidth = px(1);
      ctx.beginPath();
      ctx.arc(a0, t / 2, r, Math.PI / 2, 0, true);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Ligne de cote avec traits obliques aux extrémités, lignes d'attache et valeur. */
function drawDimension(ctx, x0, z0, x1, z1, text, px, wallFace) {
  const horizontal = z0 === z1;
  ctx.beginPath();
  ctx.moveTo(x0, z0);
  ctx.lineTo(x1, z1);
  // Lignes d'attache jusqu'au mur
  if (horizontal) {
    ctx.moveTo(x0, wallFace - 0.05);
    ctx.lineTo(x0, z0 - 0.1);
    ctx.moveTo(x1, wallFace - 0.05);
    ctx.lineTo(x1, z1 - 0.1);
  } else {
    ctx.moveTo(wallFace - 0.05, z0);
    ctx.lineTo(x0 - 0.1, z0);
    ctx.moveTo(wallFace - 0.05, z1);
    ctx.lineTo(x1 - 0.1, z1);
  }
  // Traits obliques à 45°
  for (const [x, z] of [
    [x0, z0],
    [x1, z1],
  ]) {
    ctx.moveTo(x - 0.06, z + 0.06);
    ctx.lineTo(x + 0.06, z - 0.06);
  }
  ctx.stroke();

  ctx.save();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.translate((x0 + x1) / 2, (z0 + z1) / 2);
  if (!horizontal) ctx.rotate(-Math.PI / 2);
  ctx.fillText(text, 0, -px(4));
  ctx.restore();
}

/** Cartouche : titre, surface, hauteur, échelle graphique, date. */
function drawTitleBlock(ctx, canvas, room, scale, height) {
  const top = canvas.height - height;
  const pad = 32;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, top, canvas.width, height);
  ctx.strokeStyle = '#d4d4d4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, top + 10);
  ctx.lineTo(canvas.width - pad, top + 10);
  ctx.stroke();

  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 26px ${FONT}`;
  ctx.fillText(`Plan — ${room.name}`, pad, top + 52);
  ctx.font = `17px ${FONT}`;
  ctx.fillStyle = '#525252';
  ctx.fillText(
    `${fmt(room.length)} × ${fmt(room.width)} m · Surface ${fmt(room.length * room.width)} m² · Hauteur sous plafond ${fmt(room.height)} m`,
    pad,
    top + 84,
  );
  ctx.fillText(
    `Room Planner 3D · ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`,
    pad,
    top + 112,
  );

  // Échelle graphique 0 – 1 – 2 m
  const unit = scale;
  const x0 = canvas.width - pad - 2 * unit;
  const y = top + 70;
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = i % 2 === 0 ? INK : '#ffffff';
    ctx.fillRect(x0 + i * unit, y, unit, 10);
  }
  ctx.strokeStyle = INK;
  ctx.strokeRect(x0, y, 2 * unit, 10);
  ctx.fillStyle = INK;
  ctx.font = `15px ${FONT}`;
  ctx.textAlign = 'center';
  ['0', '1', '2 m'].forEach((text, i) => ctx.fillText(text, x0 + i * unit, y + 32));
}

/** Génère et télécharge le plan 2D en PNG. */
export function exportPlanPNG(room, furniture, walls) {
  const canvas = drawPlan(room, furniture, walls);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      downloadBlob(blob, `plan-2d-${slugify(room.name)}.png`);
      resolve();
    }, 'image/png');
  });
}
