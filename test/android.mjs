// Installs the app on a connected Android device and uses it like a person would.
// Run by .github/workflows/android.yml: `node test/android.mjs path/to.apk`
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { _android as android } from 'playwright-core';

const pkg = 'io.github.lukenapier.openfile';
const wait = ms => new Promise(r => setTimeout(r, ms));
mkdirSync('android-shots', { recursive: true });

const [device] = await android.devices();
device.setDefaultTimeout(30_000);
let shots = 0;
const shot = name => device.screenshot({ path: `android-shots/${++shots}-${name}.png` });
const sh = async command => (await device.shell(command)).toString();
const open = async () => {
  await sh(`am start -W -n ${pkg}/.MainActivity`);
  // The WebView's first page can be replaced while the app starts, which drops the connection.
  for (let tries = 1; ; tries++) {
    try {
      await wait(2000);
      const page = await (await device.webView({ pkg })).page();
      page.setDefaultTimeout(15_000);
      await page.waitForSelector('main');
      return page;
    } catch (e) {
      const pid = (await sh(`pidof ${pkg}`)).trim();
      console.log(`     attempt ${tries}: ${e.message.split('\n')[0]} (app ${pid ? 'running' : 'NOT running'})`);
      if (tries === 4) throw e;
      if (!pid) await sh(`am start -W -n ${pkg}/.MainActivity`);
    }
  }
};
let failed = 0;
let page;
const step = async (name, run) => {
  try {
    const note = await run();
    console.log('ok  ', name, note ?? '');
  } catch (e) {
    failed++;
    console.log('FAIL', name, '\n', e.message);
    await shot('failed').catch(() => {});
    const crash = await sh('logcat -b crash -d -t 200');
    if (crash.includes(pkg)) console.log(crash.slice(-5000));
    const pid = (await sh(`pidof ${pkg}`)).trim();
    if (pid) console.log((await sh(`logcat -d -t 60 --pid=${pid} Capacitor:V Capacitor/Console:V AndroidRuntime:V '*:S'`)).slice(-2500));
    // Start the next check from the home screen.
    await sh(`am force-stop ${pkg}`);
    page = await open();
  }
};
/** Where the page starts on the screen: older WebViews sit below the status bar. */
let webTop = 0;
const findWebTop = async () => {
  await sh('uiautomator dump /sdcard/ui.xml');
  webTop = Number((await sh('cat /sdcard/ui.xml')).match(/class="android.webkit.WebView"[^>]*bounds="\[\d+,(\d+)\]/)?.[1] ?? 0);
};
/** Taps a square with a real finger-down, finger-up. */
const tapSquare = async (page, square) => {
  const at = await page.evaluate(s => {
    const r = document.querySelector('.board').getBoundingClientRect();
    const z = r.width / 8;
    return { x: (r.x + (s.charCodeAt(0) - 96.5) * z) * devicePixelRatio, y: (r.y + (8.5 - Number(s[1])) * z) * devicePixelRatio };
  }, square);
  await sh(`input tap ${Math.round(at.x)} ${Math.round(at.y + webTop)}`);
};

/** Finds a native button by its id and taps the middle of it. */
const tapNative = async id => {
  for (let tries = 0; tries < 10; tries++) {
    await sh('uiautomator dump /sdcard/ui.xml');
    const node = (await sh('cat /sdcard/ui.xml')).match(new RegExp(`${pkg}:id/${id}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`));
    if (node) {
      const [left, top, right, bottom] = node.slice(1).map(Number);
      return sh(`input tap ${(left + right) / 2} ${(top + bottom) / 2}`);
    }
    await wait(1000);
  }
  throw new Error(`${id} isn't on screen`);
};

await device.installApk(readFileSync(process.argv[2]));


await step('opens', async () => {
  page = await open();
  await page.waitForSelector('#find');
  await wait(1000);
  await shot('home');
  return page.evaluate(() => navigator.userAgent.match(/Chrome\/\d+/)[0]);
});
await step('keeps clear of the status bar', async () => {
  const top = await page.evaluate(() => document.querySelector('h1').getBoundingClientRect().top);
  const hidden = await page.evaluate(() => screen.height - innerHeight);
  assert(top > 30, `title starts at ${top}px`);
  return `page is ${hidden}px shorter than the screen`;
});
await step('imports a PGN and trains with touch', async () => {
  await page.click('#find');
  await page.fill('#pgn', '[Event "Italian"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 *');
  await page.click('#load');
  await page.click('#add');
  await page.click('#room-hammer');
  await page.click('#hammer');
  await wait(2000);
  await findWebTop();
  for (let rep = 0; rep < 3; rep++) {
    for (const square of ['e2', 'e4', 'g1', 'f3', 'f1', 'c4']) {
      await tapSquare(page, square);
      await wait(250);
    }
    await wait(500);
  }
  await shot('hammer');
  console.log(`     page starts ${webTop}px down`);
  assert.equal((await page.textContent('#reps')).trim(), '3');
});
await step('back button steps back through the app', async () => {
  for (const wanted of ['#hammer', '#room-learn', '#today, #caught-up']) {
    await sh('input keyevent KEYCODE_BACK');
    await page.waitForSelector(wanted);
  }
});
await step('opens a study shared from another app', async () => {
  await sh(`am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'https://lichess.org/study/LLGCk9Bp/p4clScVW' -n ${pkg}/.MainActivity`);
  await page.waitForSelector('#add', { timeout: 40_000 });
  await shot('shared');
  const title = await page.textContent('h1');
  assert.match(title, /Ponziani/);
  await page.click('#add');
  await page.waitForSelector('#room-learn');
  await page.click('#back');
});
await step('imports from the Lichess page inside the app', async () => {
  await page.click('#find');
  await page.click('button.second:has-text("Popular")');
  await wait(6000);
  await shot('lichess');
  const views = device.webViews();
  const pages = await Promise.all(views.map(v => v.page()));
  const lichess = pages.find(p => p.url().includes('lichess.org'));
  assert(lichess, `pages: ${pages.map(p => p.url())}`);
  const status = (await lichess.goto('https://lichess.org/study/LLGCk9Bp'))?.status();
  await wait(4000);
  await shot('lichess-study');
  await tapNative('lichess_import');
  await page.waitForSelector('#add', { timeout: 40_000 });
  await page.click('#back');
  return `Lichess answered ${status}`;
});
await step('keeps everything after a restart, with no connection', async () => {
  await sh('cmd connectivity airplane-mode enable');
  await sh(`am force-stop ${pkg}`);
  await wait(1000);
  page = await open();
  await page.waitForSelector('.book');
  assert.equal(await page.locator('.book').count(), 2);
  await shot('offline');
  await page.locator('.book', { hasText: 'Ponziani' }).click();
  await page.click('#room-learn');
  await page.click('#start-learn');
  for (let i = 0; i < 5; i++) await page.click('#step-next');
  await wait(500);
  await shot('learn-offline');
  await sh('cmd connectivity airplane-mode disable');
});
await device.close();
console.log(failed ? `${failed} failed.` : 'All good.');
process.exit(failed ? 1 : 0);
