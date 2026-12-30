import type { IndexedLine, SavedStudy } from './library';
import { isDue, recall, sameDay, type Memory } from './memory';

export interface PlannedLine extends IndexedLine {
  studyId: string;
  /** Chance of remembering it now; undefined for a new line. */
  recall?: number;
}
export interface Plan {
  /** Closest to being forgotten first. */
  fading: PlannedLine[];
  fresh: PlannedLine[];
}

/** Lines that can be drilled: not turned off, and each set of moves only once. */
export function activeLines(studies: SavedStudy[]): PlannedLine[] {
  const seen = new Set<string>();
  return studies.flatMap(study => {
    const off = new Set(study.off);
    return study.index.flatMap(line => {
      if (off.has(line.key) || seen.has(line.id)) return [];
      seen.add(line.id);
      return [{ ...line, studyId: study.id }];
    });
  });
}

/** What to practise today: everything about to be forgotten, plus a few new lines. */
export function planToday(
  studies: SavedStudy[],
  memory: Record<string, Memory>,
  learned: Set<string>,
  newPerDay: number,
  now: number,
): Plan {
  const lines = activeLines(studies);
  const fading = lines
    .filter(l => memory[l.id] && isDue(memory[l.id], now))
    .map(l => ({ ...l, recall: recall(memory[l.id], now) }))
    .sort((a, b) => a.recall - b.recall);
  // New lines started any other way today count too, so days don't pile up.
  const startedToday = lines.filter(l => memory[l.id] && sameDay(memory[l.id].made, now)).length;
  const room = Math.max(0, newPerDay - startedToday);
  const unseen = lines.filter(l => !memory[l.id] && !l.game);
  // Understand first, then memorise: lines already read in Learn go first.
  const fresh = [...unseen.filter(l => learned.has(l.key)), ...unseen.filter(l => !learned.has(l.key))].slice(0, room);
  return { fading, fresh };
}

/** Spreads new lines between familiar ones instead of bunching them at the end. */
export function interleave<T>(known: T[], fresh: T[]): T[] {
  const out: T[] = [];
  const every = known.length / (fresh.length + 1);
  let next = 0;
  known.forEach((item, i) => {
    while (next < fresh.length && i >= every * (next + 1)) out.push(fresh[next++]);
    out.push(item);
  });
  return [...out, ...fresh.slice(next)];
}
