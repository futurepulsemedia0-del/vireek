import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Standalone build for status.vireek.com. Shares no runtime code with the main app except pure parsers.
export default defineConfig({
  root: fileURLToPath(new URL('./status-site', import.meta.url)),
  envDir: fileURLToPath(new URL('.', import.meta.url)),
  css: { postcss: {} },
  build: {
    outDir: fileURLToPath(new URL('./dist-status', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: ['index.html', 'unsubscribe.html'].map((f) => fileURLToPath(new URL(`./status-site/${f}`, import.meta.url))),
    },
  },
});
