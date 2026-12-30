import type { Color } from 'chessops/types';
import type { ParsedPgn } from '../core/lines';
import type { Progress } from '../core/mastery';

interface Props {
  study: ParsedPgn;
  side: Color;
  learned: Set<string>;
  progress: Record<string, Progress>;
  unsaved: boolean;
  enter: (room: 'learn' | 'hammer') => void;
  back: () => void;
}

export function Study({ study, side, learned, progress, unsaved, enter, back }: Props) {
  const all = study.chapters.flatMap(c => c.learn);
  const read = all.filter(l => learned.has(l.key)).length;
  const ids = new Set(study.lines.map(l => l.id));
  const reps = [...ids].reduce((sum, id) => sum + (progress[id]?.reps ?? 0), 0);

  return (
    <main className="study">
      <header>
        <button id="back" className="plain" onClick={back}>
          Home
        </button>
        <h1>{study.title}</h1>
        <p>
          {study.author && `By ${study.author}. `}
          {study.chapters.length > 1 && `${study.chapters.length} chapters. `}
          You play {side === 'white' ? 'White' : 'Black'}.{' '}
          {study.url && (
            <a href={study.url} target="_blank" rel="noreferrer">
              Open on Lichess
            </a>
          )}
        </p>
        {unsaved && <p className="warn">This study is too big to remember here, so it will be gone after you close the app.</p>}
        {study.problems.length > 0 && (
          <details>
            <summary>
              {study.problems.length} {study.problems.length === 1 ? 'part was' : 'parts were'} skipped
            </summary>
            <ul>
              {study.problems.slice(0, 20).map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </details>
        )}
      </header>
      <button id="room-learn" className="door learn" onClick={() => enter('learn')}>
        <i className="piece bishop black" aria-hidden="true" />
        <b>Learn</b>
        <span>Walk through each line with every note and arrow.</span>
        <small>
          {read} of {all.length} lines read
        </small>
      </button>
      <button id="room-hammer" className="door hammer" onClick={() => enter('hammer')}>
        <i className="piece rook white" aria-hidden="true" />
        <b>Hammer</b>
        <span>Play your lines again and again, as fast as you like.</span>
        <small>
          {reps} {reps === 1 ? 'rep' : 'reps'} so far
        </small>
      </button>
    </main>
  );
}
