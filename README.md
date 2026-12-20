# Room Planner 3D

![Déploiement](https://github.com/Paul-Mathieu-ZE/room-planner-3d/actions/workflows/deploy.yml/badge.svg)

Application web de **visualisation et de maquettage 3D d'intérieur**. On saisit les dimensions d'une pièce, elle est générée en 3D en temps réel, puis on y place des meubles, des portes et des fenêtres. Le plan se consulte en 3D ou en vue de dessus (plan 2D coté) et se sauvegarde automatiquement.

Développée en **JavaScript** avec **[Three.js](https://threejs.org/)** et **[Vite](https://vite.dev/)**, sans framework d'interface.

🔗 **Démo en ligne :** https://Paul-Mathieu-ZE.github.io/room-planner-3d/


---

## Captures d'écran

<!-- Emplacements des captures : remplace les fichiers de docs/screenshots/ par tes propres images si besoin -->

| Vue 3D | Plan 2D (vue de dessus) |
| :---: | :---: |
| ![Vue 3D de la pièce](docs/screenshots/vue-3d.png) | ![Plan 2D coté](docs/screenshots/vue-dessus.png) |

| Édition d'un meuble | Rendu réaliste |
| :---: | :---: |
| ![Meuble sélectionné](docs/screenshots/edition.png) | ![Rendu réaliste](docs/screenshots/rendu-realiste.png) |

---

## Fonctionnalités

### Génération de la pièce
- Saisie de la **longueur**, de la **largeur** et de la **hauteur** (en mètres) dans le panneau latéral.
- Sol, quadrillage de 50 cm et 4 murs générés en 3D, **mis à jour en direct** pendant la saisie.
- Les murs situés **entre la caméra et la pièce deviennent semi-transparents** pour voir l'intérieur.
- Surface et volume affichés automatiquement.

### Navigation
- **OrbitControls** : rotation (clic gauche), déplacement (clic droit), zoom (molette).
- Bouton pour basculer entre la **vue 3D** (perspective) et la **vue de dessus** (plan 2D orthographique avec cotes, noms des meubles, symboles de portes et fenêtres, indicateur du nord).
- Bouton **Recentrer** pour recadrer la vue sur la pièce.

### Rendu réaliste
Un interrupteur **Rendu réaliste** (mémorisé dans le navigateur) active :
- des **textures procédurales** générées en code dans des `<canvas>` (aucune image à télécharger) : parquet en chêne avec joints en relief, veinage du bois, trame des tissus, enduit des murs ;
- un **éclairage d'environnement** (`RoomEnvironment` + PMREM) pour les reflets sur le métal et les surfaces laquées ;
- le **tone mapping** « Neutral » et des ombres plus douces ;
- l'**occlusion ambiante** (`GTAOPass`) en vue 3D : coins, pieds de meubles et zones de contact s'assombrissent naturellement.

### Bibliothèque de meubles
Tous les meubles sont modélisés en code à partir de formes simples (`BoxGeometry`, `CylinderGeometry`) avec des dimensions réalistes :

| Meuble | Dimensions (l × p × h) |
| --- | --- |
| Lit double | 160 × 200 × 100 cm |
| Canapé 3 places | 200 × 90 × 83 cm |
| Table | 160 × 90 × 75 cm |
| Chaise | 45 × 45 × 90 cm |
| Armoire 2 portes | 120 × 60 × 200 cm |
| Bureau avec caisson | 120 × 60 × 75 cm |
| Lampadaire (avec lumière) | 40 × 40 × 160 cm |

### Édition
- **Clic** sur un meuble pour le sélectionner (surbrillance bleue + boîte englobante).
- **Glisser-déposer** sur le sol par raycasting, en vue 3D comme en vue de dessus.
- **R** : rotation de 90° · **Suppr** : suppression · **Échap** : désélection.
- Les meubles **restent toujours à l'intérieur de la pièce**, y compris quand on la redimensionne.
- Un nouveau meuble est placé automatiquement sur un emplacement libre.

### Portes et fenêtres
- Ajout d'une **porte** (90 × 204 cm) ou d'une **fenêtre** (120 × 115 cm, allège à 90 cm) sur le mur choisi (nord, sud, est, ouest).
- Curseur pour déplacer chaque ouverture le long de son mur, sans chevauchement ni dépassement des angles.
- Les murs sont reconstruits avec de vraies ouvertures (trumeaux, allège, linteau).

### Sauvegarde
- **Sauvegarde automatique** dans le `localStorage` du navigateur, restaurée au chargement.
- **Export** du plan en fichier JSON et **import** d'un plan JSON (avec validation et messages d'erreur).
- Bouton **Nouveau plan vide**.

### Interface
- Design sobre, panneau latéral, notifications discrètes, adaptée aux petits écrans.
- Ombres activées, éclairage **ambiant + directionnel**.

---

## Raccourcis

| Action | Commande |
| --- | --- |
| Tourner autour de la pièce | Clic gauche + glisser (vue 3D) |
| Déplacer la vue | Clic droit + glisser (clic gauche aussi en vue de dessus) |
| Zoomer | Molette |
| Sélectionner un meuble | Clic sur le meuble |
| Déplacer un meuble | Glisser le meuble |
| Pivoter de 90° | `R` |
| Supprimer | `Suppr` (ou `Retour arrière` sur Mac) |
| Désélectionner | `Échap` ou clic dans le vide |

---

## Installation

Prérequis : **Node.js 20.19+ ou 22.12+** (exigence de Vite 8) et npm.

```bash
git clone https://github.com/Paul-Mathieu-ZE/room-planner-3d.git
cd room-planner-3d
npm install
```

## Lancement

```bash
# Serveur de développement avec rechargement à chaud
npm run dev
```

Ouvre ensuite **http://localhost:5173/room-planner-3d/** (le chemin `/room-planner-3d/` vient de l'option `base` de `vite.config.js`).

```bash
# Build de production dans le dossier dist/
npm run build

# Prévisualisation locale du build
npm run preview
```

En mode développement, les objets principaux sont accessibles dans la console du navigateur via `window.roomPlanner`.

---

## Déploiement sur GitHub Pages

Le workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) compile et publie le site **à chaque push sur `main`**.

1. Crée un dépôt GitHub nommé **`room-planner-3d`** (le nom doit correspondre à `base` dans `vite.config.js`).
2. Pousse le code, **y compris `package-lock.json`** (nécessaire pour `npm ci`).
3. Dans le dépôt : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
4. Chaque push sur `main` déclenche le déploiement (onglet **Actions**). Le site est disponible sur `https://Paul-Mathieu-ZE.github.io/room-planner-3d/`.

> Si ton dépôt porte un autre nom, modifie `base: '/room-planner-3d/'` dans `vite.config.js`.

---

## Structure du projet

```
room-planner-3d/
├── .github/workflows/deploy.yml   # Déploiement automatique sur GitHub Pages
├── docs/screenshots/              # Captures d'écran du README
├── src/
│   ├── main.js                    # Point d'entrée : scène, rendu, éclairage, liaison des modules
│   ├── room.js                    # Pièce : sol, murs, portes, fenêtres, cotes, transparence
│   ├── furniture.js               # Catalogue des meubles et gestion des meubles placés
│   ├── controls.js                # Caméras 3D / plan, OrbitControls, sélection et glisser-déposer
│   ├── ui.js                      # Panneau latéral et notifications
│   ├── storage.js                 # localStorage, export / import JSON, validation
│   ├── realism.js                 # Rendu réaliste : textures, environnement, occlusion ambiante
│   └── style.css                  # Styles de l'interface
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

## Format du fichier JSON

```json
{
  "version": 1,
  "room": { "length": 5, "width": 4, "height": 2.5 },
  "openings": [
    { "type": "window", "wall": "nord", "offset": 1, "width": 1.2, "height": 1.15, "sill": 0.9 },
    { "type": "door", "wall": "ouest", "offset": 1.2, "width": 0.9, "height": 2.04, "sill": 0 }
  ],
  "furniture": [
    { "type": "lit", "x": -1.45, "z": -1, "rotation": 0 },
    { "type": "armoire", "x": 2.2, "z": 0.9, "rotation": 3 }
  ]
}
```

- Les distances sont en **mètres**, l'origine est au **centre de la pièce** ; `x` va d'ouest en est, `z` du nord au sud.
- `offset` : position du centre de l'ouverture par rapport au milieu du mur.
- `rotation` : nombre de quarts de tour (0 à 3).
- Types de meubles : `lit`, `canape`, `table`, `chaise`, `armoire`, `bureau`, `lampe`.

---

## Technologies

- [Three.js](https://threejs.org/) — rendu WebGL, `OrbitControls`, `CSS2DRenderer`, `EffectComposer` + `GTAOPass`
- [Vite](https://vite.dev/) — serveur de développement et build
- [GitHub Actions](https://docs.github.com/actions) + [GitHub Pages](https://pages.github.com/) — déploiement continu

## Licence

MIT
