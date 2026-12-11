/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative base: the build can be served from any static path.
  base: './',
  plugins: [react()],
  build: {
    // three.js alone is ~700 kB minified; the app is a single static page.
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // CI runners are slower; UI tests wait for real animation frames.
    testTimeout: 20000,
  },
});
