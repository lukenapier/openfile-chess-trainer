import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { Color } from 'chessops/types';
import { useEffect, useRef } from 'react';
import type { Step } from '../core/lines';
import { createBoard, positionAt, showPosition } from './board';

/** A board that shows whatever position it's given, and lets either side move if `onMove` is set. */
export function BoardView(props: { fen: string; last?: Step; side: Color; shapes: DrawShape[]; motion: boolean; onMove?: (from: Key, to: Key) => void }) {
  const { fen, last, side, shapes, motion, onMove } = props;
  const el = useRef<HTMLDivElement>(null);
  const board = useRef<Api>(null);
  const live = useRef(onMove);
  live.current = onMove;
  useEffect(() => {
    const cg = createBoard(el.current!, side, (from, to) => live.current?.(from, to));
    board.current = cg;
    const resize = new ResizeObserver(() => cg.redrawAll());
    resize.observe(el.current!);
    return () => {
      resize.disconnect();
      cg.destroy();
      el.current?.replaceChildren();
    };
  }, [side]);
  useEffect(() => {
    if (!board.current) return;
    showPosition(board.current, fen, last, onMove && positionAt(fen).turn, true, motion);
    board.current.setAutoShapes(shapes);
  });
  return (
    <div className="frame">
      <div className="board" ref={el} />
    </div>
  );
}
