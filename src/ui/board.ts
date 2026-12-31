import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawBrush, DrawBrushes, DrawShape } from '@lichess-org/chessground/draw';
import type { Dests, Key } from '@lichess-org/chessground/types';
import { Chess, normalizeMove } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { parseFen } from 'chessops/fen';
import type { Color, NormalMove, SquareName } from 'chessops/types';
import { makeSan, parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { makeSquare, makeUci, parseSquare, parseUci } from 'chessops/util';
import type { Shape, Step } from '../core/lines';

const brush = (key: string, color: string, lineWidth: number): DrawBrush => ({ key, color, opacity: 1, lineWidth });
const brushes = {
  // The study's own arrows.
  green: brush('g', '#0b5a39', 8),
  red: brush('r', '#b3262e', 8),
  blue: brush('b', '#2f6db3', 8),
  yellow: brush('y', '#d99a00', 8),
  // "Play this": thicker, and a colour the study can't use.
  play: brush('p', '#ff6b4a', 13),
} satisfies DrawBrushes & Record<string, DrawBrush>;

export const positionAt = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

export function createBoard(el: HTMLElement, side: Color, onMove: (from: Key, to: Key) => void): Api {
  el.setAttribute('role', 'img');
  return Chessground(el, {
    orientation: side,
    coordinates: false,
    highlight: { lastMove: true, check: true },
    animation: { enabled: true, duration: 140 },
    movable: { free: false, color: undefined, showDests: false, events: { after: onMove } },
    premovable: { enabled: true, showDests: false },
    draggable: { showGhost: true },
    drawable: { enabled: false, brushes },
  });
}

/** Shows a position. `movable` is the side allowed to pick up pieces, if any. */
export function showPosition(
  cg: Api,
  fen: string,
  last: Step | undefined,
  movable: Color | undefined,
  usersTurn: boolean,
  motion: boolean,
): void {
  const pos = positionAt(fen);
  cg.state.dom.elements.wrap.setAttribute('aria-label', describe(fen));
  cg.set({
    fen,
    turnColor: pos.turn,
    check: pos.isCheck(),
    lastMove: last && [last.from, last.to],
    animation: { enabled: motion },
    movable: { color: movable, dests: movable && usersTurn ? (chessgroundDests(pos) as Dests) : new Map() },
  });
}

/** The move a drag or tap stands for, in the form lines are stored in. */
export function moveUci(fen: string, from: Key, to: Key, expected?: Step): string {
  const pos = positionAt(fen);
  const move: NormalMove = { from: parseSquare(from as SquareName), to: parseSquare(to as SquareName) };
  const uci = makeUci(normalizeMove(pos, move));
  if (!pos.board.pawn.has(move.from) || (move.to >= 8 && move.to < 56)) return uci;
  // No promotion dialog: take the study's piece if the pawn move matches, else a queen.
  return expected?.uci.startsWith(uci) ? expected.uci : `${uci}q`;
}

export const playArrow = (step: Step, whole = true): DrawShape =>
  whole ? { orig: step.from, dest: step.to, brush: 'play' } : { orig: step.from, brush: 'play' };

/** One of the moves to pick from here. */
export const optionArrow = (step: Step, main: boolean): DrawShape => ({ orig: step.from, dest: step.to, brush: main ? 'play' : 'yellow' });

export const studyShapes = (shapes: Shape[]): DrawShape[] =>
  shapes.map(s => ({ orig: s.from, dest: s.to === s.from ? undefined : s.to, brush: s.color }));

/** The position in words, for screen readers. */
function describe(fen: string): string {
  const { board } = positionAt(fen);
  const side = (color: Color) =>
    (['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'] as const)
      .map(role => {
        const at = [...board.pieces(color, role)].map(makeSquare);
        return at.length ? `${role} ${at.join(' ')}` : '';
      })
      .filter(Boolean)
      .join(', ');
  return `White: ${side('white')}. Black: ${side('black')}.`;
}

const bare = (san: string) => san.replace(/[+#x=]/g, '').replace(/0/g, 'O').toLowerCase();

/**
 * Reads a typed move such as "Nf3" or "g1f3". `sure` is false while more typing could still
 * make it a different legal move.
 */
export function typedMove(fen: string, text: string): { from: Key; to: Key; sure: boolean } | undefined {
  const pos = positionAt(fen);
  const typed = text.trim();
  const move = parseSan(pos, typed.replace(/0/g, 'O')) ?? parseUci(typed.toLowerCase());
  if (!move || !isNormal(move) || !pos.isLegal(normalizeMove(pos, move))) return undefined;
  let sure = true;
  for (const [from, dests] of pos.allDests())
    for (const to of dests) {
      const san = bare(makeSan(pos, { from, to }));
      if (san !== bare(typed) && san.startsWith(bare(typed))) sure = false;
    }
  return { from: makeSquare(move.from) as Key, to: makeSquare(move.to) as Key, sure };
}

export const lichessBoard = (fen: string, side: Color): string =>
  `https://lichess.org/analysis/standard/${fen.replace(/ /g, '_')}?color=${side}`;
