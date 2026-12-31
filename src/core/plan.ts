import { cardsOf, moveText, type Line } from './lines';
import type { IndexedLine } from './library';
import { isDue, recall, type Memory } from './memory';

export interface PlannedLine extends IndexedLine {
  /** The study or repertoire it came from. */
  from: string;
}

/** Lines that can be drilled: not turned off, and each set of moves only once. */
export function activeLines(places: { id: string; index: IndexedLine[]; off: string[] }[]): PlannedLine[] {
  const seen = new Set<string>();
  return places.flatMap(place => {
    const off = new Set(place.off);
    return place.index.flatMap(line => {
      if (off.has(line.key) || seen.has(line.id)) return [];
      seen.add(line.id);
      return [{ ...line, from: place.id }];
    });
  });
}

export interface Task {
  /** Only the stretch that needs work, with a run-up. */
  line: Line;
  /** Chance of remembering its shakiest move; undefined for a new line. */
  recall?: number;
  /** The moves just before the one being asked for. Never gives the answer away. */
  prompt: string;
}
export interface Plan {
  /** Closest to being forgotten first. */
  fading: Task[];
  fresh: Task[];
}

/** New moves to take on in one go. More than this and the first are gone by the end. */
const CHUNK = 6;
/** Two moves each, so there's a run-up to the position. */
const RUN_UP = 4;

/** Cuts a line down to the part between its first and last wanted moves. */
function task(line: Line, wanted: (card: string) => boolean, chance?: number): Task {
  const plies = line.steps.flatMap((s, i) => (s.color === line.side && wanted(s.card) ? [i] : []));
  const first = plies[0];
  const steps = line.steps.slice(0, plies.at(-1)! + 1);
  const before = moveText({ ...line, steps: line.steps.slice(0, first) }, Math.max(0, first - 3));
  return {
    line: { ...line, steps, tail: [], from: Math.max(0, first - RUN_UP) },
    recall: chance,
    prompt: before ? `${before} …` : 'The first move',
  };
}

/** Everything about to be forgotten, plus `room` new lines, in as few reps as will cover it. */
export function planLines(lines: Line[], memory: Record<string, Memory>, room: number, now: number): Plan {
  const cards = new Map(lines.map(l => [l, cardsOf(l)]));
  const holding = new Map<string, Line[]>();
  for (const [line, own] of cards)
    for (const card of own) {
      const others = holding.get(card);
      if (others) others.push(line);
      else holding.set(card, [line]);
    }

  const due = new Map<string, number>();
  for (const card of holding.keys()) if (memory[card] && isDue(memory[card], now)) due.set(card, recall(memory[card], now));
  const left = new Set([...due.keys()].sort((a, b) => due.get(a)! - due.get(b)!));
  const fading: Task[] = [];
  for (const card of left) {
    // The line that covers the most of what's left, so shared moves are only asked once.
    const count = (l: Line) => cards.get(l)!.filter(c => left.has(c)).length;
    const line = holding.get(card)!.reduce((best, l) => (count(l) > count(best) ? l : best));
    fading.push(task(line, c => left.has(c), due.get(card)));
    for (const c of cards.get(line)!) left.delete(c);
  }

  const fresh: Task[] = [];
  const started = new Set<string>();
  for (const line of lines) {
    if (fresh.length >= room) break;
    const isNew = (c: string) => !memory[c] && !started.has(c);
    // A long line is learned a stretch at a time; the rest follows once this part is familiar.
    const chunk = new Set(cards.get(line)!.filter(isNew).slice(0, CHUNK));
    if (!chunk.size) continue;
    fresh.push(task(line, c => chunk.has(c)));
    for (const c of chunk) started.add(c);
  }
  return { fading, fresh };
}

/** Puts plans for different places together, taking new lines from each in turn. */
export function joinPlans(plans: Plan[], room: number): Plan {
  const fresh: Task[] = [];
  for (let i = 0; fresh.length < room && plans.some(p => p.fresh[i]); i++) fresh.push(...plans.flatMap(p => p.fresh[i] ?? []));
  return { fading: plans.flatMap(p => p.fading).sort((a, b) => a.recall! - b.recall!), fresh: fresh.slice(0, room) };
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
