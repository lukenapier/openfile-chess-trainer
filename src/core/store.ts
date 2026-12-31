import type { OnMistake } from './hammer';
import type { Progress } from './mastery';
import type { Memory } from './memory';
import type { Spots } from './spots';

export type ReplySpeed = 'instant' | 'quick' | 'steady';
export type Look = 'mixed' | 'light' | 'dark';
export type BoardColor = 'green' | 'wood' | 'blue' | 'plum' | 'grey';
export type PieceSet = 'forest' | 'ember' | 'contrast' | 'classic';

export interface Settings {
  target: number;
  fromBranch: boolean;
  onMistake: OnMistake;
  speed: ReplySpeed;
  fadingHints: boolean;
  sound: number;
  shuffled: boolean;
  newPerDay: number;
  vibration: boolean;
  motion: boolean;
  look: Look;
  board: BoardColor;
  pieces: PieceSet;
  textSize: number;
  typedMoves: boolean;
}

export const defaults: Settings = {
  target: 0,
  fromBranch: false,
  onMistake: 'retry',
  speed: 'quick',
  fadingHints: true,
  sound: 0.8,
  shuffled: false,
  newPerDay: 5,
  vibration: true,
  motion: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  look: 'mixed',
  board: 'green',
  pieces: 'forest',
  textSize: 1,
  typedMoves: false,
};

const choices: Partial<Record<keyof Settings, readonly unknown[]>> = {
  target: [0, 10, 25, 100],
  onMistake: ['retry', 'restart', 'continue'],
  speed: ['instant', 'quick', 'steady'],
  newPerDay: [0, 3, 5, 10],
  look: ['mixed', 'light', 'dark'],
  board: ['green', 'wood', 'blue', 'plum', 'grey'],
  pieces: ['forest', 'ember', 'contrast', 'classic'],
  textSize: [1, 1.15, 1.3],
};

/** Falls back to the default for anything missing or unrecognised. */
export function cleanSettings(raw: unknown): Settings {
  const from = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>;
  const entries = (Object.keys(defaults) as (keyof Settings)[]).map(key => {
    const value = from[key];
    const allowed = choices[key];
    const fine = allowed
      ? allowed.includes(value)
      : key === 'sound'
        ? typeof value === 'number' && value >= 0 && value <= 1
        : typeof value === typeof defaults[key];
    return [key, fine ? value : defaults[key]];
  });
  return Object.fromEntries(entries) as Settings;
}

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
  settings: () => cleanSettings(read('settings', {})),
  saveSettings: (settings: Settings) => write('settings', settings),
  /** Memory for each move, by card. Null until it has been carried over from whole lines. */
  memory: () => read<Record<string, Memory> | null>('cards', null),
  saveMemory: (memory: Record<string, Memory> | null) => write('cards', memory),
  /** Memory for whole lines, from before moves had their own. Only read when a study is added again. */
  lineMemory: () => read<Record<string, Memory>>('memory', {}),
  saveLineMemory: (memory: Record<string, Memory>) => write('memory', memory),
  /** New lines begun on a day. */
  started: () => read<{ day: string; lines: number }>('started', { day: '', lines: 0 }),
  saveStarted: (started: { day: string; lines: number }) => write('started', started),
  spots: () => read<Spots>('spots', {}),
  saveSpots: (spots: Spots) => write('spots', spots),
  /** Reps per local day, e.g. { "2026-12-30": 40 }. */
  days: () => read<Record<string, number>>('days', {}),
  saveDays: (days: Record<string, number>) => write('days', days),
  /** Line keys the user has walked through in Learn. */
  learned: () => read<string[]>('learned', []),
  saveLearned: (keys: string[]) => write('learned', keys),
  progress: () => read<Record<string, Progress>>('progress', {}),
  saveProgress: (progress: Record<string, Progress>) => write('progress', progress),
};
