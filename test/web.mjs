// Uses the built site in one browser engine: `node test/web.mjs chromium|firefox|webkit`
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';

const playwright = createRequire(import.meta.url)('playwright');
const engine = process.argv[2] ?? 'chromium';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
// Served from a subfolder, as GitHub Pages does.
const server = createServer((req, res) => {
  const path = join('dist', req.url.replace(/^\/app\//, '').split('?')[0] || 'index.html');
  if (!existsSync(path)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/json' }).end(readFileSync(path));
});
await new Promise(ready => server.listen(0, ready));
const url = `http://localhost:${server.address().port}/app/`;

const browser = await playwright[engine].launch();
const page = await browser.newPage({ viewport: { width: 412, height: 839 } });
page.setDefaultTimeout(8000);
const errors = [];
page.on('pageerror', e => {
  // A harmless notice, not a fault: the board resized during a resize, and is redrawn on the next frame.
  if (!e.message.startsWith('ResizeObserver loop')) errors.push(e.message);
});

const click = async square => {
  const box = await page.locator('.board').boundingBox();
  const size = box.width / 8;
  await page.mouse.click(box.x + (square.charCodeAt(0) - 96.5) * size, box.y + (8.5 - Number(square[1])) * size);
};

await page.goto(url);
await page.click('#find');
await page.fill('#pgn', '1. e4 e5 2. Nf3 Nc6 3. Bc4 { Eyes f7. } *');
await page.click('#load');
await page.click('#add');
await page.click('#room-hammer');
await page.click('#hammer');
await page.waitForTimeout(600);
for (let rep = 1; rep <= 5; rep++) {
  for (const square of ['e2', 'e4', 'g1', 'f3', 'f1', 'c4']) {
    await click(square);
    await page.waitForTimeout(250);
  }
  await page.waitForFunction(n => document.querySelector('#reps')?.textContent.trim() === String(n), rep);
  await page.waitForTimeout(500);
}
console.log(engine, '5 reps');
await page.click('#exit');

await page.goBack();
await page.waitForSelector('#room-learn');
await page.click('#room-learn');
await page.click('#start-learn');
await page.waitForSelector('#step-next');
console.log(engine, 'back button and Learn');

await page.goto(url);
await page.click('.book');
await page.click('#add-to');
await page.click('#add-rep');
await page.waitForSelector('#undo');
// Play a move of your own in, against what the study gave.
await page.click('#explore');
for (const square of ['e2', 'e4', 'e7', 'e5', 'f1', 'c4']) {
  await click(square);
  await page.waitForTimeout(150);
}
await page.click('#add-moves');
await page.waitForSelector('#remove-move');
await page.click('#back');
await page.click('#back');
await page.click('#today');
await page.waitForSelector('#restart');
await page.click('#exit');
await page.waitForSelector('#rep-white .meter');
console.log(engine, 'builds and drills a repertoire');

// Playwright can only see service workers properly in Chromium.
if (engine === 'chromium') {
  await page.evaluate(() => navigator.serviceWorker.ready);
  server.close();
  server.closeAllConnections();
}
await page.reload();
await page.waitForSelector('.book');
await page.waitForSelector('#rep-white .meter');
console.log(engine, engine === 'chromium' ? 'reloads with the server gone' : 'keeps studies after a reload');

assert.deepEqual(errors, []);
await browser.close();
server.close();
