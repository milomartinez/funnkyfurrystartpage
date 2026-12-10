import { cpSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';

const srcDir = fileURLToPath(new URL('./src', import.meta.url));
const outDir = fileURLToPath(new URL('./dist', import.meta.url));

/**
 * Copies the files the browser reads directly (manifest, locales) into dist/.
 * Per-browser manifests will be generated here later; Firefox only for now.
 */
function extensionFiles(): Plugin {
  return {
    name: 'extension-files',
    writeBundle() {
      cpSync(`${srcDir}/manifest.json`, `${outDir}/manifest.json`);
      cpSync(`${srcDir}/_locales`, `${outDir}/_locales`, { recursive: true });
    },
  };
}

export default defineConfig(({ mode }) => ({
  root: srcDir,
  base: './',
  publicDir: false,
  plugins: [vue(), extensionFiles()],
  resolve: {
    alias: [
      // Preview mode (plain http://localhost page): swap in the fake browser adapter.
      ...(mode === 'preview'
        ? [{ find: /^@\/browser$/, replacement: `${srcDir}/browser/preview.ts` }]
        : []),
      { find: '@', replacement: srcDir },
    ],
  },
  server: {
    open: '/newtab/',
  },
  build: {
    outDir,
    emptyOutDir: true,
    target: 'firefox153',
    sourcemap: mode === 'development',
    minify: mode !== 'development',
    rollupOptions: {
      input: {
        newtab: `${srcDir}/newtab/index.html`,
        // The manifest names it, so it keeps a fixed name (ADR 0004).
        background: `${srcDir}/background/index.ts`,
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
}));
