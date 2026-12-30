import { App as NativeApp } from '@capacitor/app';
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle, type PluginListenerHandle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** The differences between the Android app and the website, all in one place. */
export const isApp = Capacitor.isNativePlatform();
const embedded = window.self !== window.top;

interface LichessPlugin {
  browse(options: { url: string }): Promise<{ id?: string }>;
  addListener(name: 'shared', run: (data: { text: string }) => void): Promise<PluginListenerHandle>;
}
const Lichess = registerPlugin<LichessPlugin>('Lichess');

/** Opens Lichess inside the Android app. Resolves to a study id if one was picked. */
export const browseLichess = async (url: string): Promise<string | undefined> => (await Lichess.browse({ url })).id;

/** Text shared to the Android app from elsewhere, including whatever opened it. */
export function onShared(run: (text: string) => void): () => void {
  if (!isApp) return () => {};
  const listening = Lichess.addListener('shared', data => run(data.text));
  return () => void listening.then(l => l.remove());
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

/** Dark or light status bar icons, to suit whatever is behind them. */
export function setBarIcons(dark: boolean): void {
  if (isApp) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Light : SystemBarsStyle.Dark });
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
