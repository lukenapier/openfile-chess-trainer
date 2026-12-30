import type { OnMistake } from './hammer';
import type { Progress } from './mastery';

export type ReplySpeed = 'instant' | 'quick' | 'steady';
export interface Settings {
  target: number;
  fromBranch: boolean;
  onMistake: OnMistake;
  speed: ReplySpeed;
  fadingHints: boolean;
  sound: number;
  vibration: boolean;
  motion: boolean;
}

export const defaults: Settings = {
  target: 0,
  fromBranch: false,
  onMistake: 'retry',
  speed: 'quick',
  fadingHints: true,
  sound: 0.8,
  vibration: true,
  motion: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
};

export function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`openfile:${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
/** Returns false when the browser has no room or blocks storage. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(`openfile:${key}`, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const store = {
  settings: (): Settings => ({ ...defaults, ...read<Partial<Settings>>('settings', {}) }),
  saveSettings: (settings: Settings) => write('settings', settings),
  /** Line keys the user has walked through in Learn. */
  learned: () => read<string[]>('learned', []),
  saveLearned: (keys: string[]) => write('learned', keys),
  progress: () => read<Record<string, Progress>>('progress', {}),
  saveProgress: (progress: Record<string, Progress>) => write('progress', progress),
};
