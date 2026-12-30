import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode single` packs the whole app into one HTML file for quick playtests. Such a page may not be
// allowed to reach Lichess, so OPENFILE_STARTER can name a local PGN of the starter study to pack in.
// Never commit that file: the study belongs to its author.
const starter = process.env.OPENFILE_STARTER;
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [react(), viteSingleFile()] : [react()],
  define: {
    __STARTER_PGN__: JSON.stringify(mode === 'single' && starter ? readFileSync(starter, 'utf8') : ''),
  },
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
}));
