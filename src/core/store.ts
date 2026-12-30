import type { Color } from 'chessops/types';
import type { OnMistake } from './hammer';
import type { Progress } from './mastery';

/** Milestone 1 storage: one course, kept in localStorage. IndexedDB comes with the library. */
export interface SavedCourse {
  pgn: string;
  side: Color;
}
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
  /** Line ids picked last time; empty means all of them. */
  selected: string[];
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
  selected: [],
};

function read<T>(key: string, fallback: T): T {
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
  course: () => read<SavedCourse | null>('course', null),
  saveCourse: (course: SavedCourse) => write('course', course),
  settings: (): Settings => ({ ...defaults, ...read<Partial<Settings>>('settings', {}) }),
  saveSettings: (settings: Settings) => write('settings', settings),
  progress: () => read<Record<string, Progress>>('progress', {}),
  saveProgress: (progress: Record<string, Progress>) => write('progress', progress),
};
