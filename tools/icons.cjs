// Draws every app icon from one shape. Needs Playwright: `node tools/icons.cjs`
const { chromium } = require('playwright');
const { writeFileSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

// A rook standing on an open file, on a 100-unit grid.
const files = '<path fill="#e9573a" d="M0 0h31v100H0zM69 0h31v100H69z"/>';
const rook =
  '<g fill="#fff4d9" stroke="#0a1f18" stroke-width="5" stroke-linejoin="round"><path d="M33 42h34l3 33H30z"/><path d="M24 17q0-3 3-3h8q3 0 3 3v6h6v-6q0-3 3-3h6q3 0 3 3v6h6v-6q0-3 3-3h8q3 0 3 3v19q0 8-8 8H32q-8 0-8-8z"/><path d="M27 73h46q9 0 9 9v3q0 5-5 5H23q-5 0-5-5v-3q0-9 9-9z"/></g>';
const svg = (inner, clip = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${clip}${inner}</svg>`;
const scaled = k => `<g transform="translate(${50 - 50 * k} ${50 - 52 * k}) scale(${k})">${rook}</g>`;
const ground = `<path fill="#ff6b4a" d="M0 0h100v100H0z"/>${files}`;
const shaped = (shape, k) => svg(`<g clip-path="url(#c)">${ground}${scaled(k)}</g>`, `<clipPath id="c">${shape}</clipPath>`);

const rounded = shaped('<rect width="100" height="100" rx="22"/>', 0.74);
const round = shaped('<circle cx="50" cy="50" r="50"/>', 0.64);
const full = svg(ground + scaled(0.6));
const bare = svg(scaled(0.46));

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const png = async (image, size, file) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${image}`);
    const to = path.join(root, file);
    mkdirSync(path.dirname(to), { recursive: true });
    await page.screenshot({ path: to, omitBackground: true });
  };
  writeFileSync(path.join(root, 'public/icon.svg'), rounded);
  await png(rounded, 192, 'public/icon-192.png');
  await png(rounded, 512, 'public/icon-512.png');
  await png(full, 512, 'public/icon-maskable-512.png');
  for (const [name, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    const dir = `android/app/src/main/res/mipmap-${name}`;
    await png(rounded, 48 * k, `${dir}/ic_launcher.png`);
    await png(round, 48 * k, `${dir}/ic_launcher_round.png`);
    await png(bare, 108 * k, `${dir}/ic_launcher_foreground.png`);
  }
  await browser.close();
})();
