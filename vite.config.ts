import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Makes the site installable, and lists every built file in the service worker so it works offline. */
const offline = (): Plugin => ({
  name: 'offline',
  apply: 'build',
  transformIndexHtml: html =>
    html.replace(
      '<!--pwa-->',
      '<link rel="manifest" href="./manifest.webmanifest" />\n    <link rel="icon" href="./icon.svg" />\n    <link rel="apple-touch-icon" href="./icon-192.png" />',
    ),
  generateBundle(_, bundle) {
    const files = ['./', ...Object.keys(bundle).filter(f => f !== 'index.html'), ...readdirSync('public')];
    const print = createHash('sha256');
    for (const item of Object.values(bundle)) print.update(item.type === 'chunk' ? item.code : item.source);
    for (const file of readdirSync('public')) print.update(readFileSync(`public/${file}`));
    this.emitFile({
      type: 'asset',
      fileName: 'sw.js',
      source: readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', print.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files)),
    });
  },
});

// `--mode single` packs the whole app into one HTML file for quick playtests. Such a page may not be
// allowed to reach Lichess, so OPENFILE_STARTER can name a local PGN of the starter study to pack in.
// Never commit that file: the study belongs to its author.
const starter = process.env.OPENFILE_STARTER;
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [react(), viteSingleFile()] : [react(), offline()],
  define: {
    __STARTER_PGN__: JSON.stringify(mode === 'single' && starter ? readFileSync(starter, 'utf8') : ''),
  },
  publicDir: mode === 'single' ? false : 'public',
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
}));
