import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * A fingerprint of the code the jets' portraits are drawn by. The hangar keeps its portraits as long as this stays the
 * same: keyed by the game's version, every release made every player's machine build all the jets again.
 */
function modelKey(): string {
  const h = createHash('sha256');
  const add = (p: string) => {
    if (statSync(p).isDirectory()) for (const f of readdirSync(p).sort()) add(`${p}/${f}`);
    else h.update(p.slice(p.lastIndexOf('/src/'))).update(readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  };
  for (const d of ['src/aircraft', 'src/render', 'src/ui/menu/hangar.ts']) add(fileURLToPath(new URL(d, import.meta.url)).replace(/\\/g, '/'));
  return h.digest('hex').slice(0, 12);
}

// `npm run build` produces a normal multi-file site in dist/ (GitHub Pages).
// `npm run build:single` produces one self-contained HTML file in dist-single/
// that can be opened straight from disk or hosted anywhere.
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    define: { __MODEL_KEY__: JSON.stringify(modelKey()) },
    plugins: single ? [viteSingleFile()] : [],
    // classic (non-module) workers load from blob: URLs in more hosts
    worker: { format: 'iife' },
    build: {
      outDir: single ? 'dist-single' : 'dist',
      target: 'es2022',
      chunkSizeWarningLimit: 4000,
      assetsInlineLimit: single ? 100000000 : 4096,
    },
  };
});
