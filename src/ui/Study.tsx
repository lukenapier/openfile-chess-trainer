import type { Color } from 'chessops/types';
import { useState } from 'react';
import type { ParsedPgn } from '../core/lines';
import { canSaveFiles } from './platform';
import type { Plan } from '../core/plan';
import type { Progress } from '../core/mastery';

interface Props {
  study: ParsedPgn;
  side: Color;
  learned: Set<string>;
  progress: Record<string, Progress>;
  unsaved: boolean;
  plan: Plan | null;
  /** Brings back what's fading in this study alone. */
  review: () => void;
  addTo: () => void;
  enter: (room: 'learn' | 'hammer') => void;
  /** Resolves to a sentence about what changed. */
  refresh: () => Promise<string>;
  edit: () => void;
  savePgn: () => void;
  reset: () => void;
  remove: () => void;
  back: () => void;
}

export function Study({ study, side, learned, progress, unsaved, plan, review, addTo, enter, refresh, edit, savePgn, reset, remove, back }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [removing, setRemoving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const all = study.chapters.flatMap(c => c.learn);
  const read = all.filter(l => learned.has(l.key)).length;
  const ids = new Set(study.lines.map(l => l.id));
  const reps = [...ids].reduce((sum, id) => sum + (progress[id]?.reps ?? 0), 0);

  const update = async () => {
    setBusy(true);
    setMessage('');
    try {
      setMessage(await refresh());
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    }
    setBusy(false);
  };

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
        {unsaved && <p className="warn">This browser won't let the app save studies, so this one will be gone after you close it.</p>}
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
      <div className="review">
        <button id="add-to" className="go" onClick={addTo}>
          Add to repertoire
          <small>The whole study, or just some chapters</small>
        </button>
        {plan && plan.fading.length + plan.fresh.length > 0 && (
          <button id="review" className="second" onClick={review}>
            {plan.fading.length ? 'Save what’s fading here' : 'Learn something new here'}
            <small>
              {[plan.fading.length && `${plan.fading.length} to recall`, plan.fresh.length && `${plan.fresh.length} to start`].filter(Boolean).join(', ')}
            </small>
          </button>
        )}
      </div>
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
      <footer>
        {removing ? (
          <>
            <p>Remove this study? Your reps are kept in case you add it again.</p>
            <button id="remove-yes" className="plain" onClick={remove}>
              Remove it
            </button>
            <button id="remove-no" className="plain" autoFocus onClick={() => setRemoving(false)}>
              Keep it
            </button>
          </>
        ) : (
          <>
            {study.url && (
              <button id="refresh" className="plain" disabled={busy} onClick={() => void update()}>
                {busy ? 'Checking Lichess…' : 'Refresh from Lichess'}
              </button>
            )}
            <button id="edit" className="plain" onClick={edit}>
              Change chapters or side
            </button>
            {canSaveFiles && (
              <button id="save-pgn" className="plain" onClick={savePgn}>
                Save as PGN
              </button>
            )}
            <button
              id="reset"
              className="plain"
              onClick={() => {
                if (resetting) {
                  reset();
                  setMessage('Progress reset.');
                }
                setResetting(!resetting);
              }}
            >
              {resetting ? 'Tap again to forget every move in this study' : 'Reset progress'}
            </button>
            <button id="remove" className="plain" onClick={() => setRemoving(true)}>
              Remove
            </button>
          </>
        )}
        <p role="status">{message}</p>
      </footer>
    </main>
  );
}
