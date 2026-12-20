/**
 * ui.js — Panneau latéral : champs de dimensions, bibliothèque de meubles,
 * sélection, portes/fenêtres, import/export et notifications.
 *
 * Ce module ne manipule pas la scène 3D : il appelle les fonctions
 * (« handlers ») fournies par main.js.
 */

const $ = (selector) => document.querySelector(selector);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Formate un nombre à la française avec n décimales. */
const fmt = (v, digits = 2) =>
  v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Dimensions en centimètres : 1.6 × 2 → « 160 × 200 cm ». */
const cm = (...values) => `${values.map((v) => Math.round(v * 100)).join(' × ')} cm`;

export class UI {
  /**
   * @param {object} options
   * @param {object} options.catalog catalogue des meubles
   * @param {object} options.walls murs disponibles
   * @param {object} options.openingTypes types d'ouvertures
   * @param {object} options.roomLimits bornes des dimensions
   * @param {object} options.handlers callbacks fournis par main.js
   */
  constructor({ catalog, walls, openingTypes, roomLimits, handlers }) {
    this.catalog = catalog;
    this.walls = walls;
    this.openingTypes = openingTypes;
    this.roomLimits = roomLimits;
    this.h = handlers;
    this.current = { length: 0, width: 0, height: 0 }; // dernières dimensions valides

    this.el = {
      length: $('#room-length'),
      width: $('#room-width'),
      height: $('#room-height'),
      surface: $('#room-surface'),
      name: $('#room-name'),
      viewButtons: [...document.querySelectorAll('[data-view]')],
      photo: $('#btn-photo'),
      photoStatus: $('#photo-status'),
      partitionField: $('#partition-field'),
      partitionLength: $('#partition-length'),
      exportPlan: $('#btn-export-plan'),
      exportView: $('#btn-export-view'),
      recenter: $('#btn-recenter'),
      realistic: $('#toggle-realistic'),
      library: $('#furniture-library'),
      selectionInfo: $('#selection-info'),
      rotate: $('#btn-rotate'),
      remove: $('#btn-delete'),
      openingType: $('#opening-type'),
      openingWall: $('#opening-wall'),
      addOpening: $('#btn-add-opening'),
      openingList: $('#opening-list'),
      exportBtn: $('#btn-export'),
      importBtn: $('#btn-import'),
      fileInput: $('#file-import'),
      reset: $('#btn-reset'),
      saveStatus: $('#save-status'),
      viewBadge: $('#view-badge'),
      compass: $('#compass'),
      help: $('#help-overlay'),
      toasts: $('#toast-container'),
    };

    this._bindRoomInputs();
    this._buildLibrary();
    this._buildOpeningSelects();
    this._bindButtons();
  }

  /* ------------------------------- Pièce -------------------------------- */

  _bindRoomInputs() {
    this.el.name.addEventListener('input', () => this.h.onRenameRoom(this.el.name.value));

    for (const key of ['length', 'width', 'height']) {
      const input = this.el[key];
      const { min, max } = this.roomLimits[key];
      input.min = String(min);
      input.max = String(max);

      // Mise à jour en direct pendant la saisie, uniquement si la valeur est valide
      input.addEventListener('input', () => {
        const value = parseFloat(input.value);
        const valid = Number.isFinite(value) && value >= min && value <= max;
        input.classList.toggle('invalid', !valid);
        if (valid) this.h.onRoomChange({ [key]: value });
      });

      // À la validation (Entrée / perte du focus) : on corrige une valeur hors bornes
      input.addEventListener('change', () => {
        const value = parseFloat(input.value);
        const fixed = Number.isFinite(value) ? clamp(value, min, max) : this.current[key];
        input.value = String(fixed);
        input.classList.remove('invalid');
        this.h.onRoomChange({ [key]: fixed });
      });
    }
  }

  /** Affiche les dimensions de la pièce dans les champs et la surface. */
  setRoomName(name) {
    if (document.activeElement !== this.el.name) this.el.name.value = name;
  }

  setRoomDimensions({ length, width, height }) {
    const values = { length, width, height };
    this.current = values;
    for (const key of Object.keys(values)) {
      const input = this.el[key];
      if (document.activeElement !== input) input.value = String(values[key]);
      input.classList.remove('invalid');
    }
    this.el.surface.textContent = `Surface : ${fmt(length * width)} m² · Volume : ${fmt(length * width * height, 1)} m³`;
  }

  /* ------------------------------- Meubles ------------------------------ */

  _buildLibrary() {
    this.el.library.innerHTML = '';
    for (const [type, def] of Object.entries(this.catalog)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'furniture-btn';
      button.title = `Ajouter : ${def.label}`;
      button.innerHTML = `<strong></strong><small></small>`;
      button.querySelector('strong').textContent = def.label;
      button.querySelector('small').textContent = cm(def.size.w, def.size.d);
      button.addEventListener('click', () => this.h.onAddFurniture(type));
      this.el.library.appendChild(button);
    }
  }

  /**
   * Affiche le meuble sélectionné.
   * @param {{type:string,rotation:number,size:{w:number,d:number,h:number}}|null} item
   */
  setSelection(item) {
    const hasItem = Boolean(item);
    this.el.rotate.disabled = !hasItem;
    this.el.remove.disabled = !hasItem;
    const resizable = hasItem && this.catalog[item.type].resizable;
    this.el.partitionField.hidden = !resizable;
    if (resizable && document.activeElement !== this.el.partitionLength) {
      this.el.partitionLength.value = String(item.size.w);
    }
    if (!hasItem) {
      this.el.selectionInfo.textContent = 'Aucun meuble sélectionné. Cliquez sur un meuble dans la scène.';
      this.el.selectionInfo.classList.remove('selected');
      return;
    }
    const def = this.catalog[item.type];
    const { w, d, h } = item.size;
    this.el.selectionInfo.textContent = `${def.label} — ${cm(w, d)}, h ${Math.round(h * 100)} cm · ${item.rotation * 90}°`;
    this.el.selectionInfo.classList.add('selected');
  }

  /* -------------------------------- Vue --------------------------------- */

  setViewMode(mode) {
    for (const button of this.el.viewButtons)
      button.setAttribute('aria-pressed', String(button.dataset.view === mode));
    this.el.viewBadge.textContent = {
      '3d': 'Vue 3D',
      top: 'Plan 2D — vue de dessus',
      eye: 'Visite — hauteur des yeux (1,60 m)',
    }[mode];
    this.el.compass.hidden = mode !== 'top';
    this.el.help.textContent = {
      '3d': 'Clic gauche : tourner · Clic droit : déplacer · Molette : zoom · Glisser un meuble : le déplacer',
      top: 'Glisser le fond : déplacer le plan · Molette : zoom · Glisser un meuble : le déplacer',
      eye: 'Glisser : regarder autour · Z Q S D / flèches / molette : marcher · Glisser un meuble : le déplacer',
    }[mode];
  }

  /**
   * État du rendu photo.
   * @param {{active:boolean, text?:string}} state
   */
  setPhotoState({ active, text = '' }) {
    this.el.photo.textContent = active ? 'Arrêter le rendu photo' : 'Rendu photo (path tracing)';
    this.el.photo.classList.toggle('active', active);
    this.el.photoStatus.hidden = !text;
    this.el.photoStatus.textContent = text;
    for (const button of this.el.viewButtons) button.disabled = active && button.dataset.view === 'top';
  }

  /** Coche (ou décoche) l'interrupteur du rendu réaliste. */
  setRealistic(enabled) {
    this.el.realistic.checked = enabled;
  }

  /* -------------------------- Portes et fenêtres ------------------------ */

  _buildOpeningSelects() {
    for (const [value, def] of Object.entries(this.openingTypes)) {
      this.el.openingType.add(new Option(def.label, value));
    }
    for (const [value, def] of Object.entries(this.walls)) {
      this.el.openingWall.add(new Option(def.label, value));
    }
    this.el.openingWall.value = 'sud';
  }

  /**
   * Affiche la liste des ouvertures avec un curseur de position pour chacune.
   * @param {import('./room.js').Room} room
   */
  renderOpenings(room) {
    const list = this.el.openingList;
    list.innerHTML = '';
    if (room.openings.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'hint';
      empty.textContent = 'Aucune porte ni fenêtre.';
      list.appendChild(empty);
      return;
    }

    for (const o of room.openings) {
      const li = document.createElement('li');
      li.className = 'opening-item';

      const head = document.createElement('div');
      head.className = 'opening-head';
      const title = document.createElement('span');
      title.textContent = `${this.openingTypes[o.type].label} · mur ${this.walls[o.wall].label}`;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'icon-btn';
      del.title = 'Supprimer';
      del.setAttribute('aria-label', 'Supprimer');
      del.textContent = '×';
      del.addEventListener('click', () => this.h.onRemoveOpening(o.id));
      head.append(title, del);

      const { min, max } = room.getOpeningLimits(o);
      const range = document.createElement('input');
      range.type = 'range';
      range.min = String(min);
      range.max = String(max);
      range.step = '0.01';
      range.value = String(o.offset);
      range.disabled = min === max;
      range.setAttribute('aria-label', 'Position le long du mur');

      const pos = document.createElement('small');
      pos.className = 'opening-pos';
      const updateText = () => {
        pos.textContent = describeOpeningPosition(o, room);
      };
      updateText();

      range.addEventListener('input', () => {
        const applied = this.h.onMoveOpening(o.id, parseFloat(range.value));
        range.value = String(applied);
        updateText();
      });

      li.append(head, range, pos);
      list.appendChild(li);
    }
  }

  /* ------------------------------ Boutons ------------------------------- */

  _bindButtons() {
    this.el.recenter.addEventListener('click', () => this.h.onRecenter());
    for (const button of this.el.viewButtons) {
      button.addEventListener('click', () => this.h.onSetView(button.dataset.view));
    }
    this.el.photo.addEventListener('click', () => this.h.onTogglePhoto());
    this.el.exportPlan.addEventListener('click', () => this.h.onExportPlan());
    this.el.exportView.addEventListener('click', () => this.h.onExportView());
    this.el.partitionLength.addEventListener('change', () => {
      const value = parseFloat(this.el.partitionLength.value);
      if (Number.isFinite(value)) this.h.onPartitionLength(value);
    });
    this.el.realistic.addEventListener('change', () => this.h.onToggleRealistic(this.el.realistic.checked));
    this.el.rotate.addEventListener('click', () => this.h.onRotate());
    this.el.remove.addEventListener('click', () => this.h.onDelete());
    this.el.addOpening.addEventListener('click', () =>
      this.h.onAddOpening(this.el.openingType.value, this.el.openingWall.value),
    );
    this.el.exportBtn.addEventListener('click', () => this.h.onExport());
    this.el.importBtn.addEventListener('click', () => this.el.fileInput.click());
    this.el.fileInput.addEventListener('change', () => {
      const file = this.el.fileInput.files?.[0];
      if (file) this.h.onImport(file);
      this.el.fileInput.value = ''; // permet de réimporter le même fichier
    });
    this.el.reset.addEventListener('click', () => this.h.onReset());
  }

  setSaveStatus(text) {
    this.el.saveStatus.textContent = text;
  }

  /* --------------------------- Notifications ---------------------------- */

  /**
   * Affiche un message temporaire.
   * @param {string} message
   * @param {'info'|'success'|'error'} [type]
   */
  toast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    this.el.toasts.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('leaving');
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }
}

/** Distance entre l'angle de référence du mur et le bord de l'ouverture. */
function describeOpeningPosition(o, room) {
  const horizontal = o.wall === 'nord' || o.wall === 'sud';
  const span = horizontal ? room.length : room.width;
  const fromCorner = o.offset - o.width / 2 + span / 2;
  return `À ${fmt(Math.max(0, fromCorner))} m de l'angle ${horizontal ? 'ouest' : 'nord'} · largeur ${Math.round(o.width * 100)} cm`;
}
