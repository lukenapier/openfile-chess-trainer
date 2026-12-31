import { createEmptyCard, fsrs, Rating, type Card, type Grade } from 'ts-fsrs';

/** A line's place on its forgetting curve. Dates are milliseconds so it stores as plain JSON. */
export interface Memory {
  due: number;
  last: number;
  made: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: number;
}

/** How a rep went. Help of any kind means it wasn't recalled, so it can't count as remembered. */
export type Outcome = 'recalled' | 'helped' | 'missed';

// Whole days only: repeats within a session are handled by the session itself.
const scheduler = fsrs({ enable_short_term: false, enable_fuzz: true, request_retention: 0.9 });

const DAY = 864e5;

/**
 * The scheduler counts whole 24-hour periods. People count days: last night to this morning is one.
 * So it's only ever given midnights, in UTC so clock changes can't make a day come up short.
 */
function calendarDay(time: number): Date {
  const local = new Date(time);
  return new Date(Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()));
}

const toCard = (m: Memory): Card => ({
  ...createEmptyCard(calendarDay(m.made)),
  due: calendarDay(m.due),
  last_review: calendarDay(m.last),
  stability: m.stability,
  difficulty: m.difficulty,
  reps: m.reps,
  lapses: m.lapses,
  state: m.state,
  scheduled_days: Math.max(0, Math.round((m.due - m.last) / DAY)),
});

export function endOfDay(now: number): number {
  const day = new Date(now);
  day.setHours(23, 59, 59, 999);
  return day.getTime();
}
export const sameDay = (a: number, b: number): boolean => endOfDay(a) === endOfDay(b);

/** Due any time today counts, so an evening rep comes back in the morning. */
export const isDue = (m: Memory, now: number): boolean => m.due <= endOfDay(now);

/** Chance of remembering the line right now, from 0 to 1. */
export const recall = (m: Memory, now: number): number =>
  scheduler.forgetting_curve(Math.max(0, now - m.last) / DAY, m.stability);

/**
 * Updates a line after a rep. Extra reps before it's due leave the schedule alone: cramming feels
 * like learning, but the gap is what shows whether it stuck.
 */
export function remember(m: Memory | undefined, outcome: Outcome, now: number): Memory {
  if (m && !isDue(m, now)) return m;
  // A brand new line comes back soon even when it went well.
  const good: Grade = m ? Rating.Good : Rating.Hard;
  const grade: Grade = outcome === 'recalled' ? good : outcome === 'helped' && m ? Rating.Hard : Rating.Again;
  const { card } = scheduler.next(m ? toCard(m) : createEmptyCard(calendarDay(now)), calendarDay(now), grade);
  return {
    due: now + Math.max(1, card.scheduled_days) * DAY,
    last: now,
    made: m?.made ?? now,
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
  };
}

/** Lines played before scheduling existed: check them today. */
export const unscheduled = (now: number): Memory => ({ ...remember(undefined, 'helped', now - 864e5), due: now, made: now - 864e5 });

export function strength(m: Memory | undefined, now: number): 'New' | 'Strong' | 'Fading' | 'Slipping' {
  if (!m) return 'New';
  const chance = recall(m, now);
  return chance < 0.75 ? 'Slipping' : isDue(m, now) || chance < 0.92 ? 'Fading' : 'Strong';
}

/** How well a whole line is known: as well as its shakiest move. Undefined until every move has been met. */
export function lineMemory(cards: string[], memory: Record<string, Memory>): Memory | undefined {
  let weakest: Memory | undefined;
  for (const card of cards) {
    const m = memory[card];
    if (!m) return undefined;
    if (!weakest || m.due < weakest.due) weakest = m;
  }
  return weakest;
}

/**
 * Memory used to be kept for whole lines. Hands each line's memory to its moves, giving shared moves
 * the best of the lines they're in. Moves that already have their own are left alone.
 */
export function fromLines(
  lines: { id: string; cards: string[] }[],
  byLine: Record<string, Memory>,
  memory: Record<string, Memory>,
): Record<string, Memory> {
  const found: Record<string, Memory> = {};
  for (const line of lines) {
    const m = byLine[line.id];
    if (!m) continue;
    for (const card of line.cards) if (!memory[card] && !(found[card]?.stability >= m.stability)) found[card] = m;
  }
  return Object.keys(found).length ? { ...memory, ...found } : memory;
}

/** "today", "tomorrow", "in 5 days", "in 3 months". */
export function whenDue(m: Memory, now: number): string {
  if (isDue(m, now)) return 'today';
  const days = Math.round((endOfDay(m.due) - endOfDay(now)) / 864e5);
  if (days <= 1) return 'tomorrow';
  return days < 60 ? `in ${days} days` : `in ${Math.round(days / 30)} months`;
}
