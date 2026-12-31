import { App as NativeApp } from '@capacitor/app';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** The differences between the Android app and the website, all in one place. */
export const isApp = Capacitor.isNativePlatform();
const embedded = window.self !== window.top;

interface OpenfilePlugin {
  paintBars(options: { color: string }): Promise<void>;
  browse(options: { url: string }): Promise<{ id?: string }>;
  addListener(name: 'shared', run: (data: { text: string }) => void): Promise<PluginListenerHandle>;
}
const Native = registerPlugin<OpenfilePlugin>('Openfile');

/** Opens Lichess inside the Android app. Resolves to a study id if one was picked. */
export const browseLichess = async (url: string): Promise<string | undefined> => (await Native.browse({ url })).id;

/** Text shared to the Android app from elsewhere, including whatever opened it. */
export function onShared(run: (text: string) => void): () => void {
  if (!isApp) return () => {};
  const listening = Native.addListener('shared', data => run(data.text));
  return () => void listening.then(l => l.remove());
}

/** Lichess has to send people back here afterwards, which it can't do to an embedded page or a file. */
export const canSignIn = isApp || (!embedded && location.protocol.startsWith('http'));

/** Where Lichess returns to after a sign-in. The app has an address of its own. */
export const returnAddress = async (): Promise<string> =>
  isApp ? `${(await NativeApp.getInfo()).id}://signin` : location.origin + location.pathname;

/** Opens Lichess's sign-in page: the phone's own browser in the app, this tab on the web. */
export function openSignIn(url: string): void {
  if (isApp) window.open(url, '_blank');
  else location.assign(url);
}

/** Runs when Lichess sends someone back after a sign-in. */
export function onSignIn(run: (address: string) => void): () => void {
  if (isApp) {
    const listening = NativeApp.addListener('appUrlOpen', ({ url }) => run(url));
    return () => void listening.then(l => l.remove());
  }
  const answer = new URLSearchParams(location.search);
  if (answer.has('state') && (answer.has('code') || answer.has('error'))) {
    const { href } = location;
    history.replaceState(null, '', location.pathname);
    run(href);
  }
  return () => {};
}

/** Embedded pages usually can't download files. */
export const canSaveFiles = isApp || !embedded;

/** Hands a text file to the user: a download on the web, the share sheet on Android. */
export async function saveFile(name: string, text: string, type: string): Promise<void> {
  if (isApp) {
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try {
      await Share.share({ title: name, files: [uri] });
    } catch (e) {
      // Closing the share sheet without choosing anything isn't a problem.
      if (!/cancel/i.test(String(e))) throw e;
    }
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Matches the phone's status and navigation bars to the current screen. */
export function matchBars(): void {
  if (!isApp) return;
  const solid = [document.querySelector('main'), document.body, document.documentElement]
    .map(e => (e ? getComputedStyle(e).backgroundColor : ''))
    .find(c => /^rgb\(/.test(c));
  if (!solid) return;
  const hex = solid.match(/\d+/g)!.slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0'));
  void Native.paintBars({ color: `#${hex.join('')}` });
}

/** Presses whichever button on screen means "back". Returns false on the home screen. */
function goBack(): boolean {
  for (const id of ['sheet-close', 'close', 'finish', 'exit', 'back']) {
    const button = document.getElementById(id);
    if (button) {
      button.click();
      return true;
    }
  }
  return false;
}

/** Makes the phone's back button and the browser's back button work like the app's own. */
export function handleBack(): void {
  if (isApp) {
    void NativeApp.addListener('backButton', () => {
      if (!goBack()) void NativeApp.minimizeApp();
    });
    return;
  }
  if (embedded) return;
  // One spare history entry sits on top while there's somewhere in the app to go back to.
  const settle = () => {
    const deep = ['sheet-close', 'close', 'finish', 'exit', 'back'].some(id => document.getElementById(id));
    if (deep && !history.state?.deep) history.pushState({ deep: true }, '');
  };
  addEventListener('popstate', () => {
    goBack();
    setTimeout(settle);
  });
  addEventListener('click', () => setTimeout(settle));
}

export function workOffline(): void {
  if (isApp || embedded || !import.meta.env.PROD || import.meta.env.MODE === 'single' || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.register('./sw.js').catch(() => {
    // The site still works; it just needs a connection.
  });
}
