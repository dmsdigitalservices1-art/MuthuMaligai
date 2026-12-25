import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build output goes to ../admin-react so the existing Vercel static deploy
// serves it at /admin-react/ with no build command. base './' keeps asset
// paths relative so it also works from GitHub Pages subpaths.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: '../admin-react',
    emptyOutDir: true,
  },
});
