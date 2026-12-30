import { castlingSide, normalizeMove, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { type Node, parsePgn, type PgnNodeData, startingPosition } from 'chessops/pgn';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { isNormal, type Color, type SquareName } from 'chessops/types';
import { kingCastlesTo, makeSquare, makeUci } from 'chessops/util';

export interface Step {
  san: string;
  /** Normalised UCI: castling is king-takes-rook, so it compares reliably. */
  uci: string;
  from: SquareName;
  /** Where the piece visibly lands (g1, not h1, when castling). */
  to: SquareName;
  color: Color;
  capture: boolean;
  check: boolean;
  /** Position after the move. */
  fen: string;
}

export interface Line {
  id: string;
  chapter: string;
  startFen: string;
  steps: Step[];
}

export interface ParsedPgn {
  title: string;
  lines: Line[];
  /** Human-readable notes on anything that could not be used. */
  problems: string[];
}

const CHAPTER_HEADERS = ['ChapterName', 'Event'];

/** Position identity without move counters, so transpositions match. */
export const positionKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

export const fenBefore = (line: Line, ply: number): string =>
  ply === 0 ? line.startFen : line.steps[ply - 1].fen;

function hash(text: string): string {
  // Two 32-bit FNV-1a passes; plenty to tell a device's lines apart.
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

function readStep(pos: Position, san: string): Step | undefined {
  const move = parseSan(pos, san);
  if (!move || !isNormal(move)) return undefined;
  const color = pos.turn;
  const side = castlingSide(pos, move);
  const to = side ? kingCastlesTo(color, side) : move.to;
  const enPassant = pos.board.pawn.has(move.from) && move.to === pos.epSquare;
  const capture = !side && (pos.board.occupied.has(move.to) || enPassant);
  const uci = makeUci(normalizeMove(pos, move));
  const cleanSan = makeSanAndPlay(pos, move);
  return {
    san: cleanSan,
    uci,
    from: makeSquare(move.from),
    to: makeSquare(to),
    color,
    capture,
    check: pos.isCheck(),
    fen: makeFen(pos.toSetup()),
  };
}

/** Splits every variation in a PGN into its own line for the given side. */
export function linesFromPgn(pgn: string, side: Color): ParsedPgn {
  const problems: string[] = [];
  const found: Line[] = [];
  const games = parsePgn(pgn);
  let title = '';

  games.forEach((game, index) => {
    const header = CHAPTER_HEADERS.map(h => game.headers.get(h)).find(v => v && v !== '?');
    const name = header ?? `Chapter ${index + 1}`;
    title ||= game.headers.get('StudyName') ?? (header ? header.split(':')[0].trim() : '');
    const chapter = title && name.startsWith(`${title}:`) ? name.slice(title.length + 1).trim() : name;

    if (!game.moves.children.length) {
      if (game.headers.has('FEN') || header) problems.push(`“${chapter}” has no moves.`);
      return;
    }
    const start = startingPosition(game.headers);
    if (start.isErr) {
      problems.push(`“${chapter}” starts from a position the app can't read.`);
      return;
    }
    if (start.value.rules !== 'chess') {
      problems.push(`“${chapter}” is a chess variant, which isn't supported.`);
      return;
    }
    const startFen = makeFen(start.value.toSetup());

    const finish = (steps: Step[]) => {
      // A trailing opponent move leaves nothing to answer, so drop it.
      let end = steps.length;
      while (end > 0 && steps[end - 1].color !== side) end--;
      if (!end) return;
      const kept = steps.slice(0, end);
      found.push({
        id: hash(`${side}|${positionKey(startFen)}|${kept.map(s => s.uci).join(' ')}`),
        chapter,
        startFen,
        steps: kept,
      });
    };

    // Explicit stack: long games would otherwise risk deep recursion.
    const stack: { node: Node<PgnNodeData>; pos: Position; steps: Step[] }[] = [
      { node: game.moves, pos: start.value, steps: [] },
    ];
    while (stack.length) {
      const { node, pos, steps } = stack.pop()!;
      const next: typeof stack = [];
      for (const child of node.children) {
        const after = pos.clone();
        const step = readStep(after, child.data.san);
        if (step) next.push({ node: child, pos: after, steps: [...steps, step] });
        else problems.push(`“${chapter}”: couldn't read the move ${child.data.san}.`);
      }
      if (next.length) stack.push(...next.reverse());
      else finish(steps);
    }
  });

  return { title: title || 'My lines', lines: withoutRepeats(found), problems };
}

/** Drops exact duplicates and lines that are only the opening part of another. */
function withoutRepeats(lines: Line[]): Line[] {
  const prefixes = new Set<string>();
  const path = (line: Line, length: number) =>
    `${positionKey(line.startFen)}|${line.steps.slice(0, length).map(s => s.uci).join(' ')}`;
  for (const line of lines)
    for (let n = 1; n < line.steps.length; n++) prefixes.add(path(line, n));
  const seen = new Set<string>();
  return lines.filter(line => {
    if (seen.has(line.id) || prefixes.has(path(line, line.steps.length))) return false;
    seen.add(line.id);
    return true;
  });
}

const sharedPlies = (a: Line, b: Line): number => {
  if (positionKey(a.startFen) !== positionKey(b.startFen)) return 0;
  let n = 0;
  while (n < a.steps.length && n < b.steps.length && a.steps[n].uci === b.steps[n].uci) n++;
  return n;
};

/** How many plies this line shares with every related line, i.e. where it first branches. */
export function branchPly(line: Line, all: Line[]): number {
  let first = Infinity;
  for (const other of all) {
    if (other.id === line.id) continue;
    const shared = sharedPlies(line, other);
    if (shared > 0) first = Math.min(first, shared);
  }
  return first === Infinity ? 0 : first;
}

/** Numbered move text from `from` onwards, e.g. "3. c3 Nf6 4. d4". */
export function moveText(line: Line, from = 0): string {
  const fields = line.startFen.split(' ');
  let number = Number(fields[5]) || 1;
  const out: string[] = [];
  line.steps.forEach((step, i) => {
    if (i >= from) {
      if (step.color === 'white') out.push(`${number}. ${step.san}`);
      else out.push(i === from ? `${number}… ${step.san}` : step.san);
    }
    if (step.color === 'black') number++;
  });
  return out.join(' ');
}
