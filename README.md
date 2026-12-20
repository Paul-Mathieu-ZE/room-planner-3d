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

| Visite à hauteur d'yeux | Export du plan 2D |
| :---: | :---: |
| ![Visite](docs/screenshots/visite.png) | ![Plan 2D exporté](docs/screenshots/export-plan-2d.png) |

---

## Fonctionnalités

### Génération de la pièce
- Saisie de la **longueur**, de la **largeur** et de la **hauteur** (en mètres) dans le panneau latéral.
- Sol, quadrillage de 50 cm et 4 murs générés en 3D, **mis à jour en direct** pendant la saisie.
- Les murs situés **entre la caméra et la pièce deviennent semi-transparents** pour voir l'intérieur.
- Surface et volume affichés automatiquement.

### Navigation
- **OrbitControls** : rotation (clic gauche), déplacement (clic droit), zoom (molette).
- Trois vues : **3D** (orbite autour de la pièce), **Plan 2D** (vue de dessus orthographique avec cotes, nom et surface, symboles de portes et fenêtres, nord) et **Visite** (à hauteur d'yeux, 1,60 m, avec plafond : on regarde autour en glissant la souris et on marche avec Z Q S D, les flèches ou la molette).
- Bouton **Recentrer** pour recadrer la vue sur la pièce.

### Rendu réaliste
Un interrupteur **Rendu réaliste** (mémorisé dans le navigateur) active :
- des **textures procédurales** générées en code dans des `<canvas>` (aucune image à télécharger) : parquet en chêne avec joints en relief, veinage du bois, trame des tissus, enduit des murs ;
- un **éclairage d'environnement** (`RoomEnvironment` + PMREM) pour les reflets sur le métal et les surfaces laquées ;
- le **tone mapping** « Neutral » et des ombres plus douces ;
- l'**occlusion ambiante** (`GTAOPass`) en vue 3D : coins, pieds de meubles et zones de contact s'assombrissent naturellement.

### Rendu photo (path tracing)
Le bouton **Rendu photo** calcule une image photoréaliste par lancer de rayons avec [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) : lumière qui rebondit sur les murs et le sol, ombres douces exactes, reflets, éclairage par le ciel et par la lampe. L'image s'affine tant que la caméra ne bouge pas, en vue 3D comme en visite.
- Nécessite **WebGPU** (Chrome ou Edge à jour) et une vraie carte graphique.
- Le moteur n'est chargé qu'au premier clic (fichiers séparés dans le build).
- L'édition est suspendue pendant le calcul ; toute modification arrête le rendu photo.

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

Les arêtes des meubles sont légèrement arrondies et les murs ont des plinthes, ce qui rend les volumes plus crédibles.

### Murs intérieurs
Pour découper l'espace en plusieurs pièces (chambre, salle de bain, couloir…) :
- bouton **Dessiner des murs** (la vue passe en plan 2D) : chaque clic pose un angle, les murs s'enchaînent ; **double-clic**, **clic droit** ou **Échap** termine la suite, un second Échap quitte l'outil ;
- **aimantation** : extrémités des autres murs, angles et faces de la pièce, angles de 45°, longueurs arrondies à 5 cm (**Maj** pour dessiner librement) ; la longueur s'affiche pendant le tracé ;
- épaisseurs : cloison 7 cm, cloison 10 cm, mur porteur 20 cm ;
- un mur se **sélectionne**, se **déplace** (glisser), **pivote** (R) et se **supprime** (Suppr) ; on peut modifier sa longueur et son épaisseur, et y ajouter des **portes** et des **fenêtres** déplaçables ;
- hauteur toujours égale à la hauteur sous plafond, plinthes des deux côtés ; les murs apparaissent sur le plan 2D exporté.

### Édition
- **Clic** sur un meuble pour le sélectionner (surbrillance bleue + boîte englobante).
- **Glisser-déposer** sur le sol par raycasting, en vue 3D comme en vue de dessus.
- **R** : rotation de 90° · **Suppr** : suppression · **Échap** : désélection.
- **Redimensionnement** : largeur, profondeur et hauteur (en cm) modifiables dans le panneau « Sélection », avec option « Garder les proportions » et retour aux dimensions d'origine. Le modèle est étiré en conséquence (en 3D comme sur le plan exporté) ; un meuble ne peut pas dépasser la taille de la pièce ni la hauteur sous plafond.
- Les meubles **restent toujours à l'intérieur de la pièce**, y compris quand on la redimensionne.
- Un nouveau meuble est placé automatiquement sur un emplacement libre.

### Portes et fenêtres
- Ajout d'une **porte** (90 × 204 cm) ou d'une **fenêtre** (120 × 115 cm, allège à 90 cm) sur le mur choisi (nord, sud, est, ouest).
- Curseur pour déplacer chaque ouverture le long de son mur, sans chevauchement ni dépassement des angles.
- Les murs sont reconstruits avec de vraies ouvertures (trumeaux, allège, linteau).

### Exports
- **Plan 2D (PNG)** : plan d'architecte en haute résolution (murs pochés, portes avec arc d'ouverture, fenêtres, mobilier symbolisé, cotes, nom et surface de la pièce, nord, échelle graphique et cartouche).
- **Vue actuelle (PNG)** : capture de la vue affichée, par exemple la **vue intérieure** en mode Visite, ou l'image photoréaliste en mode photo.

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
| Dessiner des murs | Clic par angle · double-clic / clic droit / `Échap` pour finir · `Maj` sans aimantation |
| Marcher (vue Visite) | `Z` `Q` `S` `D`, flèches ou molette |
| Regarder autour (vue Visite) | Clic gauche + glisser |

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
│   ├── walls.js                   # Murs intérieurs : dessin, aimantation, ouvertures
│   ├── controls.js                # Caméras 3D / plan, OrbitControls, sélection et glisser-déposer
│   ├── ui.js                      # Panneau latéral et notifications
│   ├── storage.js                 # localStorage, export / import JSON, validation
│   ├── realism.js                 # Rendu réaliste : textures, environnement, occlusion ambiante
│   ├── photo.js                   # Rendu photo par path tracing (WebGPU)
│   ├── export.js                  # Export du plan 2D d'architecte et des vues en PNG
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
  "room": { "name": "Chambre", "length": 5, "width": 4, "height": 2.5 },
  "openings": [
    { "type": "window", "wall": "nord", "offset": 1, "width": 1.2, "height": 1.15, "sill": 0.9 },
    { "type": "door", "wall": "ouest", "offset": 1.2, "width": 0.9, "height": 2.04, "sill": 0 }
  ],
  "furniture": [
    { "type": "lit", "x": -1.45, "z": -1, "rotation": 0, "size": { "w": 1.4, "d": 1.9, "h": 1 } },
    { "type": "armoire", "x": 2.2, "z": 0.9, "rotation": 3 }
  ],
  "walls": [
    { "a": [0.5, -2], "b": [0.5, 0], "thickness": 0.1, "openings": [{ "type": "door", "offset": 0 }] }
  ]
}
```

- Les distances sont en **mètres**, l'origine est au **centre de la pièce** ; `x` va d'ouest en est, `z` du nord au sud.
- `offset` : position du centre de l'ouverture par rapport au milieu du mur.
- `rotation` : nombre de quarts de tour (0 à 3).
- `size` (facultatif) : dimensions personnalisées d'un meuble en mètres (`w` largeur, `d` profondeur, `h` hauteur).
- `walls` : murs intérieurs du point `a` au point `b` (`[x, z]`), épaisseur en mètres ; `offset` des ouvertures mesuré depuis le milieu du mur.
- Types de meubles : `lit`, `canape`, `table`, `chaise`, `armoire`, `bureau`, `lampe`.

---

## Technologies

- [Three.js](https://threejs.org/) — rendu WebGL, `OrbitControls`, `CSS2DRenderer`, `EffectComposer` + `GTAOPass`
- [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) — path tracing WebGPU (mode photo)
- [Vite](https://vite.dev/) — serveur de développement et build
- [GitHub Actions](https://docs.github.com/actions) + [GitHub Pages](https://pages.github.com/) — déploiement continu

## Licence

MIT
