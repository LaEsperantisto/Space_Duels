import { defineConfig } from 'vite';

// Relative base so the build works from https://laesperantisto.github.io/space_duels/
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
  server: {
    host: true,
    port: 5173,
  },
});
