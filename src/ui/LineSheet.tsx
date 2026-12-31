import { useState } from 'react';
import { fenBefore, moveText, type Line } from '../core/lines';
import type { Progress } from '../core/mastery';
import { recall, strength, whenDue, type Memory } from '../core/memory';
import { lichessBoard } from './board';
import { Level } from './controls';

interface Props {
  line: Line;
  progress?: Progress;
  memory?: Memory;
  /** Left out for lines that belong to a repertoire, which are managed on its board. */
  study?: {
    pinned: boolean;
    off: boolean;
    pin: (on: boolean) => void;
    turnOff: (off: boolean) => void;
    addTo: () => void;
  };
  explore?: () => void;
  hammer: () => void;
  learn: () => void;
  reset: () => void;
  close: () => void;
}

/** Everything about one line, and everything that can be done with it. */
export function LineSheet(props: Props) {
  const { line, progress, memory, study, explore, close } = props;
  const [resetting, setResetting] = useState(false);
  const now = Date.now();
  return (
    <div className="panel" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={e => e.target === e.currentTarget && close()} onKeyDown={e => e.key === 'Escape' && close()}>
      <div>
        <h2 id="sheet-title">{line.chapter}</h2>
        <p>{moveText(line)}</p>
        <Level clean={progress?.clean ?? 0} />
        <dl className="facts">
          <dt>Reps</dt>
          <dd>
            {progress?.reps ?? 0}, {progress?.clean ?? 0} clean
          </dd>
          <dt>Memory</dt>
          <dd>{memory ? `${strength(memory, now)}, about ${Math.round(recall(memory, now) * 100)}% likely to remember` : 'Not started'}</dd>
          {memory && (
            <>
              <dt>Comes back</dt>
              <dd>{study?.off ? 'Never, while turned off' : whenDue(memory, now)}</dd>
            </>
          )}
        </dl>
        <button id="sheet-hammer" className="go" autoFocus onClick={props.hammer}>
          Hammer this line
        </button>
        <div className="row">
          <button id="sheet-learn" className="second" onClick={props.learn}>
            Learn it
          </button>
          {study && (
            <>
              <button id="sheet-add" className="second" onClick={study.addTo}>
                Add to repertoire
              </button>
              <button id="sheet-pin" className="second" onClick={() => study.pin(!study.pinned)}>
                {study.pinned ? 'Unpin' : 'Pin to home'}
              </button>
              <button id="sheet-off" className="second" onClick={() => study.turnOff(!study.off)}>
                {study.off ? 'Turn on' : 'Turn off'}
              </button>
            </>
          )}
          {explore && (
            <button id="sheet-explore" className="second" onClick={explore}>
              Open on the board
            </button>
          )}
          <button id="sheet-reset" className="second" disabled={!progress && !memory} onClick={() => (resetting ? props.reset() : setResetting(true))}>
            {resetting ? 'Tap again to reset' : 'Reset progress'}
          </button>
        </div>
        <p>
          <a href={lichessBoard(line.steps.at(-1)?.fen ?? fenBefore(line, 0), line.side)} target="_blank" rel="noreferrer">
            Open the final position on Lichess
          </a>
        </p>
        <button id="sheet-close" className="plain" onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}
