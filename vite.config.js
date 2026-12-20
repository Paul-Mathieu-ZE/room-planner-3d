import { defineConfig } from 'vite';

// Configuration Vite
// `base` doit correspondre au nom du dépôt GitHub pour que les chemins
// des ressources fonctionnent sur https://<utilisateur>.github.io/room-planner-3d/
export default defineConfig({
  base: '/room-planner-3d/',
  build: {
    outDir: 'dist',
    // Three.js pèse ~700 ko minifié : on relève le seuil d'avertissement
    chunkSizeWarningLimit: 1000,
  },
});
