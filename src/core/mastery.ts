export interface Progress {
  reps: number;
  clean: number;
}

export const LEVELS = [
  { name: 'New', at: 0 },
  { name: 'Warming up', at: 3 },
  { name: 'Steady', at: 10 },
  { name: 'Sharp', at: 25 },
  { name: 'Automatic', at: 60 },
] as const;

export interface Mastery {
  level: number;
  name: string;
  /** 0 to 1 towards the next level; 1 once fully mastered. */
  progress: number;
}

export function mastery(clean: number): Mastery {
  let level = 0;
  while (level + 1 < LEVELS.length && clean >= LEVELS[level + 1].at) level++;
  const from = LEVELS[level].at;
  const to = LEVELS[level + 1]?.at;
  return { level, name: LEVELS[level].name, progress: to ? (clean - from) / (to - from) : 1 };
}

export type AutoHint = 'move' | 'piece' | 'none';

/** Help fades out as a line gets stronger. */
export const autoHint = (clean: number): AutoHint => (clean < 1 ? 'move' : clean < 3 ? 'piece' : 'none');
