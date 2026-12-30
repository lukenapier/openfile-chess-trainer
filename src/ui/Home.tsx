import { useState } from 'react';
import type { SavedStudy } from '../core/library';
import { linesFromPgn } from '../core/lines';
import type { Progress } from '../core/mastery';
import { isDue, whenDue, type Memory } from '../core/memory';
import { activeLines, type Plan } from '../core/plan';
import { loadStarter, STARTER } from '../core/starter';

const lineup = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
const lines = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;

/** Enough to know which line it is, without giving away what comes next. */
const opening = (text: string) => `${text.split(' ').slice(0, 4).join(' ')} …`;

interface Props {
  studies: SavedStudy[];
  plan: Plan;
  spots: number;
  repsToday: number;
  learned: Set<string>;
  progress: Record<string, Progress>;
  memory: Record<string, Memory>;
  startToday: () => void;
  startSpots: () => void;
  keepGoing: () => void;
  hammerPinned: (studyId: string, key: string) => void;
  openStudy: (id: string) => void;
  preview: (pgn: string) => void;
  go: (screen: 'find' | 'mix' | 'settings') => void;
}

export function Home(props: Props) {
  const { studies, plan, spots, repsToday, learned, progress, memory, preview, go } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const now = Date.now();
  const latest = studies[0] as SavedStudy | undefined;
  const hasStarter = studies.some(s => s.id.startsWith(STARTER.id));
  const { fading, fresh } = plan;
  const active = activeLines(studies);
  const nextUp = active.flatMap(l => (memory[l.id] ? [memory[l.id]] : [])).sort((a, b) => a.due - b.due)[0] as Memory | undefined;
  const pinned = studies.flatMap(s => s.index.filter(l => s.pinned.includes(l.key)).map(l => ({ ...l, study: s })));

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      const pgn = await loadStarter();
      if (!linesFromPgn(pgn, 'white').lines.length) throw new Error('That study has no moves to play.');
      preview(pgn);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  };

  return (
    <main className="home">
      <header className="hero">
        <h1>Openfile</h1>
        <p>Play your openings until they play themselves.</p>
        <div className="shelf" aria-hidden="true">
          {lineup.map((role, i) => (
            <i key={i} className={`piece ${role} ${i % 2 ? 'black' : 'white'}`} />
          ))}
        </div>
      </header>

      <section className="again">
        {latest && (
          <div className="today">
            {fading.length + fresh.length > 0 ? (
              <button id="today" className="go" onClick={props.startToday}>
                {fading.length ? 'Save what’s fading' : 'Learn something new'}
                <small>
                  {[fading.length && `${lines(fading.length)} to recall`, fresh.length && `${lines(fresh.length)} to start`]
                    .filter(Boolean)
                    .join(', ')}
                </small>
              </button>
            ) : (
              <p className="calm" id="caught-up">
                <b>All caught up</b>
                {nextUp && !isDue(nextUp, now) ? `Your next lines come back ${whenDue(nextUp, now)}.` : 'Nothing is fading today.'}
              </p>
            )}
            {fading.length > 0 && (
              <ul aria-label="Closest to being forgotten">
                {fading.slice(0, 3).map(l => (
                  <li key={l.id}>
                    <span>{opening(l.text)}</span>
                    <b>{Math.round((l.recall ?? 0) * 100)}%</b>
                    <i>
                      <i style={{ width: `${(l.recall ?? 0) * 100}%` }} />
                    </i>
                  </li>
                ))}
              </ul>
            )}
            <div className="row">
              <button id="keep-going" className="second" onClick={props.keepGoing}>
                Keep going
                <small>
                  {latest.room === 'learn' ? 'Learn' : 'Hammer'} · {latest.title}
                </small>
              </button>
              {spots > 0 && (
                <button id="spots" className="second" onClick={props.startSpots}>
                  Trouble spots
                  <small>
                    {spots} {spots === 1 ? 'move' : 'moves'} you keep missing
                  </small>
                </button>
              )}
              <button id="mix" className="second" onClick={() => go('mix')}>
                Shuffle
                <small>Random lines from any study</small>
              </button>
            </div>
            {repsToday > 0 && (
              <p>
                {repsToday} {repsToday === 1 ? 'rep' : 'reps'} today
              </p>
            )}
          </div>
        )}

        {pinned.length > 0 && (
          <div className="shelfful">
            <h2>Pinned</h2>
            <ul>
              {pinned.map(l => (
                <li key={l.study.id + l.key}>
                  <button className="pin" onClick={() => props.hammerPinned(l.study.id, l.key)}>
                    {l.text}
                    <small>{l.study.title}</small>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {latest && (
          <div className="shelfful">
            <h2>My studies</h2>
            <ul>
              {studies.map(s => {
                const read = s.learnKeys.filter(k => learned.has(k)).length;
                const own = activeLines([s]);
                const reps = [...new Set(s.index.map(l => l.id))].reduce((sum, id) => sum + (progress[id]?.reps ?? 0), 0);
                const due = own.filter(l => memory[l.id] && isDue(memory[l.id], now)).length;
                return (
                  <li key={s.id}>
                    <button className="book" onClick={() => props.openStudy(s.id)}>
                      <i className={`piece pawn ${s.side}`} aria-hidden="true" />
                      <b>{s.title}</b>
                      <small>
                        {due > 0 && `${due} fading · `}
                        {read} of {s.learnKeys.length} read · {reps} {reps === 1 ? 'rep' : 'reps'}
                      </small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {!hasStarter && (
          <button id="starter" className={latest ? 'plain' : 'go'} disabled={busy} onClick={() => void start()}>
            {busy ? 'Loading…' : latest ? `Add ${STARTER.name}` : `Start with ${STARTER.name}`}
            {!latest && <small>A Lichess study by {STARTER.author}</small>}
          </button>
        )}
        {error && (
          <p className="status" role="alert">
            {error}
          </p>
        )}
        <div className="row ends">
          <button id="find" className="second" onClick={() => go('find')}>
            Add a study
          </button>
          <button id="settings" className="second" onClick={() => go('settings')}>
            Settings
          </button>
        </div>
      </section>
    </main>
  );
}
