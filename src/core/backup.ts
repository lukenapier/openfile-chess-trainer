import type { Color } from 'chessops/types';
import { library, makeStudy, type SavedStudy } from './library';
import { linesFromPgn } from './lines';
import type { Progress } from './mastery';
import type { Memory } from './memory';
import { readRepertoire, type Repertoire } from './repertoire';
import type { Spots } from './spots';
import { cleanSettings, store, type Settings } from './store';

export interface Backup {
  studies: SavedStudy[];
  repertoires: Repertoire[];
  settings: Settings;
  progress: Record<string, Progress>;
  /** Null in backups from before moves had their own memory. */
  memory: Record<string, Memory> | null;
  lineMemory: Record<string, Memory>;
  spots: Spots;
  days: Record<string, number>;
  learned: string[];
}

const VERSION = 2;

export const writeBackup = (studies: SavedStudy[], repertoires: Repertoire[], now = new Date()): string =>
  JSON.stringify({
    app: 'openfile',
    version: VERSION,
    made: now.toISOString(),
    // The index is rebuilt on the way in, so there's no point carrying it.
    studies: studies.map(({ index: _index, learnKeys: _learnKeys, ...rest }) => rest),
    repertoires,
    settings: store.settings(),
    progress: store.progress(),
    cards: store.memory(),
    memory: store.lineMemory(),
    spots: store.spots(),
    days: store.days(),
    learned: store.learned(),
  });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : []);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Keeps only entries where every named field is a sensible number. */
function records<T>(v: unknown, fields: (keyof T & string)[]): Record<string, T> {
  if (!isObject(v)) return {};
  return Object.fromEntries(
    Object.entries(v).flatMap(([key, entry]) =>
      isObject(entry) && fields.every(f => isCount(entry[f]))
        ? [[key, Object.fromEntries(fields.map(f => [f, entry[f]])) as T]]
        : [],
    ),
  );
}
const counts = (v: unknown): Record<string, number> =>
  isObject(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => isCount(e[1]))) : {};

/** Reads a backup file, trusting nothing in it. Throws an Error that can be shown as it is. */
export function readBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't an Openfile backup.");
  }
  if (!isObject(data) || data.app !== 'openfile' || !Array.isArray(data.studies))
    throw new Error("That file isn't an Openfile backup.");
  if (typeof data.version !== 'number' || data.version > VERSION)
    throw new Error('That backup is from a newer version of Openfile. Update the app first.');

  const studies = data.studies.flatMap((s): SavedStudy[] => {
    if (!isObject(s) || typeof s.pgn !== 'string' || (s.side !== 'white' && s.side !== 'black')) return [];
    const side: Color = s.side;
    if (!linesFromPgn(s.pgn, side).lines.length) return [];
    const made = makeStudy(s.pgn, side, strings(s.skipped));
    return [
      {
        ...made,
        picked: Array.isArray(s.picked) ? strings(s.picked) : null,
        room: s.room === 'hammer' ? 'hammer' : 'learn',
        lastOpened: isCount(s.lastOpened) ? s.lastOpened : 0,
        off: strings(s.off),
        pinned: strings(s.pinned),
      },
    ];
  });
  const memories = (v: unknown) =>
    records<Memory>(v, ['due', 'last', 'made', 'stability', 'difficulty', 'reps', 'lapses', 'state']);
  const sides: Color[] = ['white', 'black'];
  const { repertoires } = data;
  return {
    studies,
    repertoires: sides.map(side =>
      readRepertoire(Array.isArray(repertoires) ? repertoires.find(r => isObject(r) && r.side === side) : undefined, side),
    ),
    settings: cleanSettings(data.settings),
    progress: records<Progress>(data.progress, ['reps', 'clean']),
    memory: isObject(data.cards) ? memories(data.cards) : null,
    lineMemory: memories(data.memory),
    spots: counts(data.spots),
    days: counts(data.days),
    learned: strings(data.learned),
  };
}

/** Replaces everything in the app with the backup. Returns false if it wouldn't all fit. */
export async function restoreBackup(backup: Backup): Promise<boolean> {
  const wanted = new Set(backup.studies.map(s => s.id));
  // Store the new studies before letting go of the old ones.
  for (const rep of backup.repertoires) if (!(await library.saveRepertoire(rep))) return false;
  for (const study of backup.studies) if (!(await library.save(study))) return false;
  for (const old of await library.all()) if (!wanted.has(old.id)) await library.remove(old.id);
  return [
    store.saveSettings(backup.settings),
    store.saveProgress(backup.progress),
    store.saveMemory(backup.memory),
    store.saveLineMemory(backup.lineMemory),
    store.saveSpots(backup.spots),
    store.saveDays(backup.days),
    store.saveLearned(backup.learned),
  ].every(Boolean);
}
