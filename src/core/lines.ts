import { castlingSide, normalizeMove, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { type Node, parseComment, parsePgn, type PgnNodeData, startingPosition } from 'chessops/pgn';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { isNormal, type Color, type Move, type SquareName } from 'chessops/types';
import { kingCastlesTo, makeSquare, makeUci, parseUci } from 'chessops/util';

export interface Step {
  san: string;
  /** This move in this position, however it was reached. Memory is kept against this. */
  card: string;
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
  /** The author's words about this move, without arrow or clock tags. */
  note: string;
  shapes: Shape[];
}

export interface Shape {
  color: 'green' | 'red' | 'yellow' | 'blue';
  from: SquareName;
  /** Same as `from` for a highlighted square. */
  to: SquareName;
}

export interface Line {
  /** Same moves, same id, whatever chapter they came from. Reps are counted against this. */
  id: string;
  /** Unique within the study. */
  key: string;
  /** Who the user plays. */
  side: Color;
  chapter: string;
  startFen: string;
  /** Ends on the user's last move. */
  steps: Step[];
  /** Opponent moves after that: nothing to drill, but often worth reading. */
  tail: Step[];
  /** Where to begin, when the moves before that needn't be asked. */
  from?: number;
}

export interface Chapter {
  /** Lichess's chapter id where there is one, so it survives reordering; otherwise its position. */
  key: string;
  /** Position in the PGN. */
  index: number;
  name: string;
  /** A complete game with a result, rather than theory to drill. */
  game: boolean;
  intro: Pick<Step, 'note' | 'shapes'>;
  /** Every variation, for reading. */
  learn: Line[];
  /** Without the ones that ask for the same moves again, for drilling. */
  drill: Line[];
}

export interface ParsedPgn {
  title: string;
  author: string;
  /** Which side the study's board faces, if it says. */
  orientation: Color | undefined;
  /** The study on Lichess, if that is where this came from. */
  url: string;
  chapters: Chapter[];
  /** Every chapter's drill lines. */
  lines: Line[];
  /** Human-readable notes on anything that could not be used. */
  problems: string[];
}

const CHAPTER_HEADERS = ['ChapterName', 'Event'];

/** Position identity without move counters, so transpositions match. */
export const positionKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

export const fenBefore = (line: Line, ply: number): string =>
  ply === 0 ? line.startFen : line.steps[ply - 1].fen;

export function hash(text: string): string {
  // Two 32-bit FNV-1a passes; plenty to tell a device's lines apart.
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

function readComments(comments: string[] = []): Pick<Step, 'note' | 'shapes'> {
  const parsed = comments.map(parseComment);
  return {
    note: parsed.map(c => c.text.trim()).filter(Boolean).join('\n'),
    shapes: parsed.flatMap(c =>
      c.shapes.map(({ color, from, to }) => ({ color, from: makeSquare(from), to: makeSquare(to) })),
    ),
  };
}

const readStep = (pos: Position, data: PgnNodeData): Step | undefined =>
  makeStep(pos, parseSan(pos, data.san), readComments([...(data.startingComments ?? []), ...(data.comments ?? [])]));

/** Plays a move given as UCI, if it's legal. `pos` moves on. */
export function stepFromUci(pos: Position, uci: string, words: Pick<Step, 'note' | 'shapes'>): Step | undefined {
  const move = parseUci(uci);
  return move && pos.isLegal(move) ? makeStep(pos, move, words) : undefined;
}

function makeStep(pos: Position, move: Move | undefined, words: Pick<Step, 'note' | 'shapes'>): Step | undefined {
  if (!move || !isNormal(move)) return undefined;
  const before = positionKey(makeFen(pos.toSetup()));
  const color = pos.turn;
  const side = castlingSide(pos, move);
  const to = side ? kingCastlesTo(color, side) : move.to;
  const enPassant = pos.board.pawn.has(move.from) && move.to === pos.epSquare;
  const capture = !side && (pos.board.occupied.has(move.to) || enPassant);
  const uci = makeUci(normalizeMove(pos, move));
  const cleanSan = makeSanAndPlay(pos, move);
  return {
    san: cleanSan,
    card: hash(`${before}|${uci}`),
    uci,
    from: makeSquare(move.from),
    to: makeSquare(to),
    color,
    capture,
    check: pos.isCheck(),
    fen: makeFen(pos.toSetup()),
    ...words,
  };
}

/** Splits every variation in a PGN into its own line for the given side. */
export function linesFromPgn(pgn: string, side: Color): ParsedPgn {
  const problems: string[] = [];
  const chapters: Chapter[] = [];
  const games = parsePgn(pgn);
  let title = '';
  let author = '';
  let url = '';
  const facing = games[0]?.headers.get('Orientation');
  const orientation = facing === 'white' || facing === 'black' ? facing : undefined;

  games.forEach((game, index) => {
    const header = CHAPTER_HEADERS.map(h => game.headers.get(h)).find(v => v && v !== '?');
    const name = header ?? `Chapter ${index + 1}`;
    title ||= game.headers.get('StudyName') ?? (header ? header.split(':')[0].trim() : '');
    const chapter = title && name.startsWith(`${title}:`) ? name.slice(title.length + 1).trim() : name;

    author ||= (game.headers.get('Annotator') ?? '').replace(/^https:\/\/lichess\.org\/@\//, '');
    url ||= /^https:\/\/lichess\.org\/study\/\w{8}/.exec(game.headers.get('ChapterURL') ?? '')?.[0] ?? '';
    const chapterKey = /\/study\/\w{8}\/(\w{8})$/.exec(game.headers.get('ChapterURL') ?? '')?.[1] ?? String(index);
    const found: Line[] = [];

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
        key: `${chapterKey}-${hash(steps.map(s => s.uci).join(' '))}`,
        side,
        chapter,
        startFen,
        steps: kept,
        tail: steps.slice(end),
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
        const step = readStep(after, child.data);
        if (step) next.push({ node: child, pos: after, steps: [...steps, step] });
        else problems.push(`“${chapter}”: couldn't read the move ${child.data.san}.`);
      }
      if (next.length) stack.push(...next.reverse());
      else finish(steps);
    }
    const learn = withoutRepeats(found, line => [...line.steps, ...line.tail]);
    if (learn.length)
      chapters.push({
        key: chapterKey,
        index,
        name: chapter,
        // Theory chapters can carry player headers too, but they're named after their moves.
        game: !!game.headers.get('White')?.replace('?', '') && !/^\d+\s*[.…]/.test(chapter),
        intro: readComments(game.comments),
        learn,
        drill: withoutRepeats(learn),
      });
  });

  const kept = withoutEmptyShells(chapters);
  return { title: title || 'My lines', author, orientation, url, chapters: kept, lines: kept.flatMap(c => c.drill), problems };
}

const pathKey = (line: Line, steps: Step[]) =>
  `${positionKey(line.startFen)}|${steps.map(s => s.uci).join(' ')}`;

/** The user's own moves in a line, which are the ones to remember. */
export const cardsOf = (line: Line): string[] => line.steps.filter(s => s.color === line.side).map(s => s.card);

/** Drops duplicates and lines that are only the opening part of another. */
export function withoutRepeats(lines: Line[], steps: (line: Line) => Step[] = l => l.steps): Line[] {
  const prefixes = new Set<string>();
  for (const line of lines) {
    const all = steps(line);
    for (let n = 1; n < all.length; n++) prefixes.add(pathKey(line, all.slice(0, n)));
  }
  const seen = new Set<string>();
  return lines.filter(line => {
    const path = pathKey(line, steps(line));
    if (seen.has(path) || prefixes.has(path)) return false;
    seen.add(path);
    return true;
  });
}

/** Studies use bare chapters as dividers: no notes, and moves that appear elsewhere anyway. */
function withoutEmptyShells(chapters: Chapter[]): Chapter[] {
  const full = (line: Line) => [...line.steps, ...line.tail];
  const unique = new Set(withoutRepeats(chapters.flatMap(c => c.learn), full));
  return chapters.filter(
    c => c.intro.note || c.learn.some(l => unique.has(l) || full(l).some(s => s.note || s.shapes.length)),
  );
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
export function moveText(line: Pick<Line, 'startFen' | 'steps'>, from = 0): string {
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

/** The study without the chapters someone chose to leave out. */
export function keepChapters(study: ParsedPgn, skipped: string[]): ParsedPgn {
  if (!skipped.length) return study;
  const chapters = study.chapters.filter(c => !skipped.includes(c.key));
  return { ...study, chapters, lines: chapters.flatMap(c => c.drill) };
}
