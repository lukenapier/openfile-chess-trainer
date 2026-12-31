import type { Color } from 'chessops/types';
import { useState } from 'react';
import { whenDue, type Memory } from '../core/memory';
import type { Plan } from '../core/plan';
import { asStudy, below, decisions, isEmpty, places, START, type Repertoire } from '../core/repertoire';
import { cardsOf } from '../core/lines';
import { isDue } from '../core/memory';
import { canSaveFiles } from './platform';

const lines = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;

interface Props {
  rep: Repertoire;
  plan: Plan;
  memory: Record<string, Memory>;
  unsaved: boolean;
  message: string;
  undo?: () => void;
  review: () => void;
  enter: (screen: 'explore' | 'learn' | 'hammer' | 'sources' | 'choices') => void;
  savePgn: () => void;
  clear: () => void;
  back: () => void;
}

/** One colour's repertoire: what to practise, and every way to build it. */
export function RepPage({ rep, plan, memory, unsaved, message, undo, review, enter, savePgn, clear, back }: Props) {
  const [clearing, setClearing] = useState(false);
  const now = Date.now();
  const study = asStudy(rep);
  const empty = isEmpty(rep);
  const { moves, known } = below(rep, START, c => !!memory[c] && !isDue(memory[c], now));
  const open = decisions(rep).length;
  const next = study.lines
    .flatMap(l => cardsOf(l).flatMap(c => memory[c] ?? []))
    .sort((a, b) => a.due - b.due)[0] as Memory | undefined;
  const { fading, fresh } = plan;
  const name = rep.side === 'white' ? 'White' : 'Black';

  return (
    <main className="study repertoire">
      <header>
        <button id="back" className="plain" onClick={back}>
          Home
        </button>
        <h1>{name} repertoire</h1>
        {!empty && (
          <>
            <p>
              {lines(study.lines.length)}, {places(rep).size - 1} positions. You know {known} of {moves} moves.
            </p>
            <i className="meter">
              <i style={{ width: `${moves ? (100 * known) / moves : 0}%` }} />
            </i>
          </>
        )}
        {empty && <p>Everything you play as {name}, in one place. Take lines from a study, or play them in on the board.</p>}
        {message && (
          <p className="done" role="status">
            {message}
          </p>
        )}
        {undo && (
          <button id="undo" className="plain" onClick={undo}>
            Undo the last change
          </button>
        )}
        {unsaved && <p className="warn">This browser won't let the app save, so your repertoire will be gone after you close it.</p>}
      </header>

      {!empty && (
        <div className="review">
          {fading.length + fresh.length > 0 ? (
            <button id="review" className="go" onClick={review}>
              {fading.length ? 'Save what’s fading' : 'Learn something new'}
              <small>
                {[fading.length && `${lines(fading.length)} to recall`, fresh.length && `${fresh.length} to start`].filter(Boolean).join(', ')}
              </small>
            </button>
          ) : (
            <p id="caught-up">
              <b>All caught up as {name}.</b> {next && `Your next moves come back ${whenDue(next, now)}.`}
            </p>
          )}
        </div>
      )}

      <button id="explore" className="door board-door" onClick={() => enter('explore')}>
        <i className={`piece knight ${rep.side}`} aria-hidden="true" />
        <b>{empty ? 'Build' : 'Explore'}</b>
        <span>{empty ? 'Start from the first move and play your lines in.' : 'Walk through your lines on the board, and change them.'}</span>
      </button>
      <button id="from-study" className="door add-door" onClick={() => enter('sources')}>
        <i className="piece pawn white" aria-hidden="true" />
        <b>Add lines</b>
        <span>Take a whole study, a few chapters or a single line.</span>
      </button>
      {!empty && (
        <>
          <button id="room-learn" className="door learn" onClick={() => enter('learn')}>
            <i className="piece bishop black" aria-hidden="true" />
            <b>Learn</b>
            <span>Read through your lines with every note.</span>
          </button>
          <button id="room-hammer" className="door hammer" onClick={() => enter('hammer')}>
            <i className="piece rook white" aria-hidden="true" />
            <b>Hammer</b>
            <span>Everything, or just one opening, as fast as you like.</span>
          </button>
          {open > 0 && (
            <button id="choices" className="second wide" onClick={() => enter('choices')}>
              Choose your moves
              <small>
                {open} {open === 1 ? 'position has' : 'positions have'} an alternate you could play instead
              </small>
            </button>
          )}
          <footer>
            {clearing ? (
              <>
                <p>Empty your {name} repertoire? Your studies stay, and so does what you remember of each move.</p>
                <button
                  id="clear-yes"
                  className="plain"
                  onClick={() => {
                    clear();
                    setClearing(false);
                  }}
                >
                  Empty it
                </button>
                <button id="clear-no" className="plain" autoFocus onClick={() => setClearing(false)}>
                  Keep it
                </button>
              </>
            ) : (
              <>
                {canSaveFiles && (
                  <button id="save-pgn" className="plain" onClick={savePgn}>
                    Save as PGN
                  </button>
                )}
                <button id="clear" className="plain" onClick={() => setClearing(true)}>
                  Empty repertoire
                </button>
              </>
            )}
          </footer>
        </>
      )}
    </main>
  );
}

/** Pick which study to take lines from. */
export function Sources(props: { side: Color; studies: { id: string; title: string; author: string; side: Color }[]; pick: (id: string) => void; find: () => void; back: () => void }) {
  const { side, studies, pick, find, back } = props;
  // Studies for this colour are the likeliest.
  const sorted = [...studies].sort((a, b) => Number(b.side === side) - Number(a.side === side));
  return (
    <main className="room find">
      <header>
        <button id="back" className="plain" onClick={back}>
          Back
        </button>
        <h1>Add lines</h1>
        <p>{studies.length ? 'Which study?' : 'You have no studies yet. Get one from Lichess first.'}</p>
      </header>
      <div className="shelfful">
        <ul>
          {sorted.map(s => (
            <li key={s.id}>
              <button className="book" onClick={() => pick(s.id)}>
                <i className={`piece pawn ${s.side}`} aria-hidden="true" />
                <b>{s.title}</b>
                <small>{s.author && `By ${s.author}`}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <button id="find" className={studies.length ? 'second' : 'go'} onClick={find}>
        Get a new study
      </button>
    </main>
  );
}
