// Installs the app on a connected Android device and uses it like a person would.
// Run by .github/workflows/android.yml: `node test/android.mjs path/to.apk`
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { _android as android } from 'playwright-core';

const code = 'io.github.lukenapier.openfile';
const pkg = `${code}.test`;
const main = `${pkg}/${code}.MainActivity`;
const wait = ms => new Promise(r => setTimeout(r, ms));
mkdirSync('android-shots', { recursive: true });

const [device] = await android.devices();
device.setDefaultTimeout(30_000);
let shots = 0;
const shot = name => device.screenshot({ path: `android-shots/${++shots}-${name}.png` });
const sh = async command => (await device.shell(command)).toString();
const open = async () => {
  await sh(`am start -W -n ${main}`);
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
      if (!pid) await sh(`am start -W -n ${main}`);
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
    const log = (await sh('logcat -d -v time')).split('\n');
    const ours = log.filter(l => (/Capacitor/.test(l) && !/local request|Msg: (undefined|\[object)/.test(l)) || (l.includes(pkg) && /ActivityManager|ActivityTaskManager|DEBUG|AndroidRuntime|lowmemorykiller|libc/.test(l)));
    console.log(ours.slice(-35).map(l => l.slice(0, 220)).join('\n'));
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
    const node = (await sh('cat /sdcard/ui.xml')).match(new RegExp(`[\\w.]+:id/${id}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`));
    if (node) {
      const [left, top, right, bottom] = node.slice(1).map(Number);
      return sh(`input tap ${(left + right) / 2} ${(top + bottom) / 2}`);
    }
    await wait(1000);
  }
  throw new Error(`${id} isn't on screen`);
};

// Google's search app starts up after boot and crashes on these images, which slows everything down.
await sh('pm disable-user --user 0 com.google.android.googlequicksearchbox');
// The emulator's own apps can stall while it warms up, and the box saying so would cover ours.
await sh('settings put global hide_error_dialogs 1');
await sh('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
await wait(10_000);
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
  for (const wanted of ['#hammer', '#room-learn', '#start-rep']) {
    // On a slow emulator the keyboard can turn up late, and then the first press only closes it.
    if (/mInputShown=true/.test(await sh('dumpsys input_method'))) {
      console.log('     closing the keyboard first');
      await sh('input keyevent KEYCODE_BACK');
      await wait(1000);
    }
    await sh('input keyevent KEYCODE_BACK');
    try {
      await page.waitForSelector(wanted, { timeout: 6000 });
    } catch (e) {
      console.log(`     no ${wanted}; showing ids`, await page.evaluate(() => [...document.querySelectorAll('[id]')].map(n => n.id).join(' ')));
      console.log((await sh('dumpsys input_method | grep -E "mInputShown|mCurClient=|mServedView"')).slice(0, 600));
      console.log((await sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp"')).slice(0, 600));
      throw e;
    }
  }
});
await step('builds a repertoire on the board', async () => {
  await page.click('#start-rep');
  await page.click('#add-rep');
  await page.click('#explore');
  await wait(1000);
  await findWebTop();
  for (const square of ['e2', 'e4', 'c7', 'c5', 'g1', 'f3']) {
    await tapSquare(page, square);
    await wait(400);
  }
  await page.click('#add-moves');
  await page.waitForSelector('#remove-move');
  await shot('explore');
  await sh('input keyevent KEYCODE_BACK');
  await page.waitForSelector('#choices, #room-hammer');
  await wait(500);
  await shot('repertoire');
  await page.click('#back');
  await page.waitForSelector('#rep-white .meter');
  const text = await page.textContent('#rep-white');
  assert.match(text, /2 lines/);
  return text;
});
await step('opens a study shared from another app', async () => {
  await sh(`am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'https://lichess.org/study/LLGCk9Bp/p4clScVW' -n ${main}`);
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
  // Tap the first study in the list.
  const [width, height] = (await sh('wm size')).match(/(\d+)x(\d+)/).slice(1).map(Number);
  await sh(`input tap ${Math.round(width * 0.45)} ${Math.round(height * 0.355)}`);
  await wait(4000);
  await shot('lichess-study');
  await sh('uiautomator dump /sdcard/ui.xml');
  if (/security verification|you are human/i.test(await sh('cat /sdcard/ui.xml'))) {
    // Lichess sometimes checks that data centres aren't bots. That's for a person to answer, so stop here.
    await tapNative('lichess_close');
    await page.click('#back');
    return 'SKIPPED: Lichess asked for a human';
  }
  await tapNative('lichess_import');
  await page.waitForSelector('#add', { timeout: 40_000 });
  const title = await page.textContent('h1');
  await shot('lichess-preview');
  await page.click('#back');
  return title;
});
await step('signs in through the browser and comes back', async () => {
  await page.click('#find');
  await page.waitForSelector('#sign-in');
  // Android pauses the page once the browser is up, so read what's needed as the button is pressed.
  const { state, redirect } = await page.evaluate(async () => {
    document.querySelector('#sign-in').click();
    while (!localStorage['openfile:signing-in']) await new Promise(r => setTimeout(r, 5));
    return JSON.parse(localStorage['openfile:signing-in']);
  });
  await wait(5000);
  const focus = await sh('dumpsys window | grep mCurrentFocus');
  await shot('sign-in');
  assert(!focus.includes(pkg), `still in the app: ${focus}`);
  assert.equal(redirect, `${pkg}://signin`);
  // Lichess sends people back like this when they say no.
  await sh(`am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '${redirect}?error=access_denied&state=${state}'`);
  // Playwright still waits for the page the browser took over, so look at this one directly.
  let said = '';
  for (let tries = 0; tries < 20 && !said.includes('You didn’t sign in'); tries++) {
    await wait(500);
    said = await page.evaluate(() => document.body.innerText);
  }
  assert.match(said, /You didn’t sign in/);
  await shot('back-from-sign-in');
  assert.match(await sh('dumpsys window | grep mCurrentFocus'), new RegExp(pkg));
  await page.evaluate(() => document.querySelector('#back').click());
});
await step('keeps everything after a restart, with no connection', async () => {
  await sh('cmd connectivity airplane-mode enable');
  await sh(`am force-stop ${pkg}`);
  await wait(1000);
  page = await open();
  await page.waitForSelector('.book');
  await page.waitForSelector('#rep-white .meter');
  assert.equal(await page.locator('.book').count(), 2);
  assert.equal(await page.evaluate(() => fetch('https://lichess.org').then(() => 'online', () => 'offline')), 'offline');
  await shot('offline');
  await page.locator('.book', { hasText: 'Ponziani' }).click();
  await page.click('#room-learn');
  await page.click('#start-learn');
  for (let i = 0; i < 5; i++) await page.click('#step-next');
  await wait(500);
  await shot('learn-offline');
  await sh('cmd connectivity airplane-mode disable');
});
await step('saves a backup and restores it on a clean install', async () => {
  await page.click('#exit');
  await page.click('#back');
  await page.click('#back');
  await page.click('#settings');
  await page.click('#save-backup');
  await wait(4000);
  await shot('share-backup');
  assert.match(await sh('dumpsys window | grep mCurrentFocus'), /chooser|resolver|intentresolver/i);
  const backup = await sh(`run-as ${pkg} sh -c 'cat cache/openfile-backup-*.json'`);
  await sh(`pm clear ${pkg}`);
  page = await open();
  assert.equal(await page.locator('.book').count(), 0);
  await page.click('#settings');
  await page.setInputFiles('#restore-file', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await page.click('#restore-yes');
  await page.waitForSelector('.book');
  await page.waitForSelector('#rep-white .meter');
  assert.equal(await page.locator('.book').count(), 2);
  await shot('restored');
  return `${Math.round(backup.length / 1024)} KB`;
});
await device.close();
console.log(failed ? `${failed} failed.` : 'All good.');
process.exit(failed ? 1 : 0);
