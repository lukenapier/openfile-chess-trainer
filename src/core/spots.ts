import { fenBefore, type Line } from './lines';

/** Moves that keep going wrong, keyed `lineId:ply`. The number is how many clean goes it still needs. */
export type Spots = Record<string, number>;

const MOST = 3;
export const spotKey = (lineId: string, ply: number): string => `${lineId}:${ply}`;

export const missedSpot = (spots: Spots, key: string): Spots => ({ ...spots, [key]: Math.min((spots[key] ?? 0) + 1, MOST) });

export function solvedSpot(spots: Spots, key: string): Spots {
  if (!spots[key]) return spots;
  const { [key]: left, ...rest } = spots;
  return left > 1 ? { ...rest, [key]: left - 1 } : rest;
}

/** A tiny line that plays into the missed move, asks for it, and stops. */
export function spotLines(lines: Line[], spots: Spots): Line[] {
  const seen = new Set<string>();
  return lines.flatMap(line =>
    line.steps.flatMap((_, ply) => {
      const id = spotKey(line.id, ply);
      // Many lines share the same early position; ask about it once.
      const place = `${fenBefore(line, ply)}|${line.steps[ply].uci}`;
      if (!spots[id] || seen.has(place)) return [];
      seen.add(place);
      const from = Math.max(0, ply - 1);
      return [{ ...line, id, key: id, startFen: fenBefore(line, from), steps: line.steps.slice(from, ply + 1), tail: [] }];
    }),
  );
}
