import { fenBefore, type Line } from './lines';

/** Moves that keep going wrong, by card. The number is how many clean goes each still needs. */
export type Spots = Record<string, number>;

const MOST = 3;

export const missedSpot = (spots: Spots, card: string): Spots => ({ ...spots, [card]: Math.min((spots[card] ?? 0) + 1, MOST) });

export function solvedSpot(spots: Spots, card: string): Spots {
  if (!spots[card]) return spots;
  const { [card]: left, ...rest } = spots;
  return left > 1 ? { ...rest, [card]: left - 1 } : rest;
}

/** Spots used to be keyed `lineId:ply`. */
export function upgradeSpots(spots: Spots, lines: { id: string; cards: string[] }[]): Spots {
  if (!Object.keys(spots).some(k => k.includes(':'))) return spots;
  const byId = new Map(lines.map(l => [l.id, l.cards]));
  return Object.fromEntries(
    Object.entries(spots).flatMap(([key, n]) => {
      const [id, ply] = key.split(':');
      const card = ply === undefined ? key : byId.get(id)?.[Math.floor(Number(ply) / 2)];
      return card ? [[card, n]] : [];
    }),
  );
}

export const isSpotLine = (line: Line): boolean => line.key.startsWith('spot-');

/** A tiny line for each spot: plays into the missed move, asks for it, and stops. */
export function spotLines(lines: Line[], spots: Spots): Line[] {
  const seen = new Set<string>();
  return lines.flatMap(line =>
    line.steps.flatMap((step, ply) => {
      if (step.color !== line.side || !spots[step.card] || seen.has(step.card)) return [];
      seen.add(step.card);
      const from = Math.max(0, ply - 1);
      return [{ ...line, id: step.card, key: `spot-${step.card}`, startFen: fenBefore(line, from), steps: line.steps.slice(from, ply + 1), tail: [], from: 0 }];
    }),
  );
}
