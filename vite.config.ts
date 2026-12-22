import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs, so the build works from any folder on any host.
  base: './',
  worker: { format: 'es' },
  // Verovio is one large file by nature. It loads in the background.
  build: { chunkSizeWarningLimit: 9000 },
});
