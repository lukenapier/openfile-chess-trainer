import type { Color } from 'chessops/types';
import { branchPly, cardsOf, hash, keepChapters, linesFromPgn, moveText, type ParsedPgn } from './lines';
import { studyId } from './notes';
import type { Repertoire } from './repertoire';
import { read } from './store';

export interface SavedStudy {
  /** Same study and side, same id: importing again updates instead of duplicating. */
  id: string;
  pgn: string;
  side: Color;
  /** Keys of chapters left out. */
  skipped: string[];
  /** Keys of the lines ticked for hammering; null means nobody has chosen yet. */
  picked: string[] | null;
  /** Which room "Keep going" returns to. */
  room: 'learn' | 'hammer';
  lastOpened: number;
  // Kept here so the home screen can list studies without parsing them all.
  title: string;
  author: string;
  learnKeys: string[];
  /** Every line that can be drilled, in order. */
  index: IndexedLine[];
  /** Keys of lines switched off without deleting them. */
  off: string[];
  pinned: string[];
}

export interface IndexedLine {
  id: string;
  key: string;
  /** Its moves from where it branches off. */
  text: string;
  /** From a complete example game rather than theory. */
  game: boolean;
  /** The user's moves in it, by position. */
  cards: string[];
}

const parsed = new Map<string, { saved: SavedStudy; study: ParsedPgn }>();

/** Parsing a big study takes a moment, so the result is kept until its contents change. */
export function parseSaved(saved: SavedStudy): ParsedPgn {
  const hit = parsed.get(saved.id);
  if (hit && hit.saved.pgn === saved.pgn && hit.saved.skipped === saved.skipped) return hit.study;
  const study = keepChapters(linesFromPgn(saved.pgn, saved.side), saved.skipped);
  parsed.set(saved.id, { saved, study });
  return study;
}

/** Fills in anything a study saved by an older version is missing. */
export const modernise = (saved: SavedStudy): SavedStudy =>
  saved.index?.every(l => l.cards) && saved.off && saved.pinned ? saved : makeStudy(saved.pgn, saved.side, saved.skipped, saved);

export function makeStudy(pgn: string, side: Color, skipped: string[], old?: SavedStudy): SavedStudy {
  const whole = linesFromPgn(pgn, side);
  const study = keepChapters(whole, skipped);
  return {
    picked: null,
    room: 'learn',
    lastOpened: Date.now(),
    off: [],
    pinned: [],
    ...old,
    id: `${studyId(whole.url) ?? hash(pgn)}-${side}`,
    pgn,
    side,
    skipped,
    title: whole.title,
    author: whole.author,
    learnKeys: study.chapters.flatMap(c => c.learn.map(l => l.key)),
    index: study.chapters.flatMap(c =>
      c.drill.map(l => ({ id: l.id, key: l.key, text: moveText(l, branchPly(l, c.drill)), game: c.game, cards: cardsOf(l) })),
    ),
  };
}

/** What a refresh did, in words. */
export function describeUpdate(before: SavedStudy, after: SavedStudy): string {
  if (before.pgn === after.pgn) return 'Already up to date.';
  const old = new Set(before.learnKeys);
  const now = new Set(after.learnKeys);
  const added = after.learnKeys.filter(k => !old.has(k)).length;
  const gone = before.learnKeys.filter(k => !now.has(k)).length;
  if (!added && !gone) return 'Updated. The lines are the same.';
  const count = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;
  return `Updated. ${[added && `${count(added)} added`, gone && `${count(gone)} removed`].filter(Boolean).join(', ')}.`;
}

/** Line keys used to start with the chapter's position. Maps those onto today's keys. */
export function upgradeKeys(study: ParsedPgn, keys: string[]): string[] {
  const now = new Map<string, string>();
  for (const chapter of study.chapters)
    for (const line of [...chapter.learn, ...chapter.drill])
      now.set(`${chapter.index}-${line.key.split('-')[1]}`, line.key);
  return keys.map(k => now.get(k) ?? k);
}

/** The single study kept by the first playtest builds, if there is one. */
export function oldCourse(learned: string[]): { study: SavedStudy; learned: string[] } | null {
  const course = read<{ pgn: string; side: Color } | null>('course', null);
  if (!course?.pgn) return null;
  const parsed = linesFromPgn(course.pgn, course.side);
  if (!parsed.lines.length) return null;
  const settings = read<{ picked?: string[] | null; room?: 'learn' | 'hammer' }>('settings', {});
  const study = makeStudy(course.pgn, course.side, []);
  study.picked = settings.picked ? upgradeKeys(parsed, settings.picked) : null;
  study.room = settings.room ?? 'learn';
  return { study, learned: upgradeKeys(parsed, learned) };
}

export const forgetOldCourse = (): void => {
  try {
    localStorage.removeItem('openfile:course');
  } catch {
    // Nothing was stored, then.
  }
};

let db: Promise<IDBDatabase | null> | undefined;

/** Resolves to null where the browser blocks storage; the app then works until it's closed. */
function database(): Promise<IDBDatabase | null> {
  return (db ??= new Promise(resolve => {
    try {
      const request = indexedDB.open('openfile', 2);
      request.onupgradeneeded = ({ oldVersion }) => {
        if (oldVersion < 1) request.result.createObjectStore('studies', { keyPath: 'id' });
        if (oldVersion < 2) request.result.createObjectStore('repertoires', { keyPath: 'side' });
      };
      request.onsuccess = () => {
        // Another tab may be waiting to upgrade.
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => resolve(null);
      // Some embedded pages never answer at all.
      setTimeout(() => resolve(null), 3000);
    } catch {
      resolve(null);
    }
  }));
}

async function run<T>(mode: IDBTransactionMode, work: (items: IDBObjectStore) => IDBRequest<T>, name = 'studies'): Promise<T | undefined> {
  const open = await database();
  if (!open) throw new Error('No storage');
  return new Promise((resolve, reject) => {
    const transaction = open.transaction(name, mode);
    const request = work(transaction.objectStore(name));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('Storage failed'));
  });
}

export const library = {
  repertoires: async (): Promise<Repertoire[]> => {
    try {
      return (await run('readonly', s => s.getAll() as IDBRequest<Repertoire[]>, 'repertoires')) ?? [];
    } catch {
      return [];
    }
  },
  /** Returns false when it couldn't be stored. */
  saveRepertoire: async (rep: Repertoire): Promise<boolean> => {
    try {
      await run('readwrite', s => s.put(rep), 'repertoires');
      return true;
    } catch {
      return false;
    }
  },
  all: async (): Promise<SavedStudy[]> => {
    try {
      return ((await run('readonly', s => s.getAll() as IDBRequest<SavedStudy[]>)) ?? []).map(modernise);
    } catch {
      return [];
    }
  },
  /** Returns false when the study couldn't be stored. */
  save: async (study: SavedStudy): Promise<boolean> => {
    try {
      await run('readwrite', s => s.put(study));
      return true;
    } catch {
      return false;
    }
  },
  remove: async (id: string): Promise<void> => {
    try {
      await run('readwrite', s => s.delete(id));
    } catch {
      // It was never stored.
    }
  },
};
