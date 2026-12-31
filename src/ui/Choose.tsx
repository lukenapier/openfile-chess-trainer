import type { Color } from 'chessops/types';
import { moveText, type Step } from '../core/lines';
import { openingOf, type Decision } from '../core/repertoire';
import { optionArrow, positionAt } from './board';
import { INITIAL_FEN } from 'chessops/fen';
import { BoardView } from './BoardView';

interface Props {
  title: string;
  side: Color;
  /** Still to be decided, the one showing first. */
  items: Decision[];
  /** Says where a move came from, such as "New". */
  label: (item: Decision, step: Step) => string;
  pick: (item: Decision, uci: string) => void;
  /** What's offered for leaving the rest as they are. */
  stop: string;
  motion: boolean;
  back: () => void;
}

/** One position at a time: here are your moves, which do you play? */
export function Choose({ title, side, items, label, pick, stop, motion, back }: Props) {
  const item = items[0];
  if (!item) return null;
  const last = item.before.at(-1);
  const line = { startFen: INITIAL_FEN, steps: item.before };
  return (
    <main className="train explore">
      <BoardView
        fen={last?.fen ?? INITIAL_FEN}
        last={last}
        side={side}
        shapes={item.options.map(o => optionArrow(o, o.uci === item.main))}
        motion={motion}
      />
      <div className="lesson">
        <p className="where">
          {title} · {items.length === 1 ? 'last one' : `${items.length} left`}
        </p>
        <div className="note" key={item.key}>
          <h1>{positionAt(last?.fen ?? INITIAL_FEN).turn === 'white' ? 'White to move' : 'Black to move'}</h1>
          <p className="quiet">
            {openingOf(item.before) && `${openingOf(item.before)}. `}
            {item.before.length ? moveText(line, Math.max(0, item.before.length - 6)) : 'Your first move.'}
          </p>
          <ul className="branches">
            {item.options.map(o => (
              <li key={o.uci}>
                <button data-uci={o.uci} className={o.uci === item.main ? 'main' : undefined} onClick={() => pick(item, o.uci)}>
                  <b>Play {o.san}</b>
                  <em>{label(item, o)}</em>
                  {o.note && <small>{o.note.split('\n')[0]}</small>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <nav className="two">
        <button id="back" onClick={back}>
          {stop}
        </button>
        <button id="keep" className="main" onClick={() => pick(item, item.main)}>
          Keep {item.options.find(o => o.uci === item.main)?.san}
        </button>
      </nav>
    </main>
  );
}
