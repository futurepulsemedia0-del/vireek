// vite.one.config.ts — build of the private staff console (one.vireek.com) into dist/_one.
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { staffRoutesPlugin } from './scripts/one/vite-plugin.mjs';

/** Dev only: every page request gets one.html, as the Worker does in production. */
const devShell: Plugin = {
  name: 'vireek-one-dev-shell',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.headers.accept?.includes('text/html')) req.url = '/one.html';
      next();
    });
  },
};

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/_one/' : '/',
  publicDir: command === 'build' ? false : 'public',
  plugins: [react(), staffRoutesPlugin(), devShell],
  resolve: { alias: { '@': '/src' } },
  define: command === 'serve' ? { 'import.meta.env.VITE_ENABLED_HOSTS': JSON.stringify('one') } : {},
  server: { port: 5174 },
  build: {
    outDir: 'dist/_one',
    emptyOutDir: true,
    rollupOptions: {
      input: 'one.html',
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-supabase': ['@supabase/supabase-js'],
        },
      },
    },
  },
}));
