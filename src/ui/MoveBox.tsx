import type { Key } from '@lichess-org/chessground/types';
import { useEffect, useRef, useState } from 'react';
import { typedMove } from './board';

/** Play by typing: "Nf3", "O-O" or "g1f3". Moves go in as soon as they can only mean one thing. */
export function MoveBox({ fen, ready, play }: { fen: string; ready: boolean; play: (from: Key, to: Key) => void }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ready) input.current?.focus({ preventScroll: true });
  }, [ready, fen]);

  const attempt = (value: string, entered: boolean) => {
    const move = ready ? typedMove(fen, value) : undefined;
    if (move && (move.sure || entered)) {
      setText('');
      play(move.from, move.to);
    } else setText(value);
  };
  return (
    <form
      className="typed"
      onSubmit={e => {
        e.preventDefault();
        attempt(text, true);
      }}
    >
      <input
        ref={input}
        id="type-move"
        className="field"
        aria-label="Type your move"
        placeholder="Type a move, like Nf3"
        value={text}
        onChange={e => attempt(e.target.value, false)}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
    </form>
  );
}
