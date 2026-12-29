import { defineConfig, type Plugin } from 'vite';

/**
 * Build als klassisches Skript (IIFE, defer) statt ES-Modul:
 * so läuft das Spiel auch per Doppelklick von der Festplatte (file://) – komplett offline.
 */
function classicScript(): Plugin {
  return {
    name: 'classic-script',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler: (html) =>
        html
          .replace(/<script type="module" crossorigin src=/g, '<script defer src=')
          .replace(/<link rel="stylesheet" crossorigin href=/g, '<link rel="stylesheet" href='),
    },
  };
}

// Build landet direkt im Prototyp-Ordner (GitHub Pages): prototypes/kib-desktop
export default defineConfig({
  base: './',
  plugins: [classicScript()],
  build: {
    outDir: '../../kib-desktop',
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 0,
    modulePreload: false,
    rollupOptions: {
      output: { format: 'iife' },
    },
  },
  server: { host: true },
});
