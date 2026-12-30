import type { Color } from 'chessops/types';
import { useMemo, useState } from 'react';
import type { SavedStudy } from '../core/library';
import { linesFromPgn, type Chapter } from '../core/lines';
import { Choice } from './controls';

interface Props {
  pgn: string;
  old?: SavedStudy;
  add: (side: Color, skipped: string[]) => void;
  back: () => void;
}

/** Look a study over and choose what to keep before it goes in the library. */
export function Preview({ pgn, old, add, back }: Props) {
  const [side, setSide] = useState<Color>(() => old?.side ?? linesFromPgn(pgn, 'white').orientation ?? 'white');
  const [skipped, setSkipped] = useState(() => new Set(old?.skipped));
  const study = useMemo(() => linesFromPgn(pgn, side), [pgn, side]);
  const theory = study.chapters.filter(c => !c.game);
  const games = study.chapters.filter(c => c.game);
  const kept = study.chapters.filter(c => !skipped.has(c.key));
  const lines = kept.reduce((sum, c) => sum + c.learn.length, 0);

  const set = (chapters: Chapter[], on: boolean) => {
    const next = new Set(skipped);
    for (const c of chapters) on ? next.delete(c.key) : next.add(c.key);
    setSkipped(next);
  };
  const row = (c: Chapter) => (
    <label key={c.key} className="keep">
      <input
        type="checkbox"
        id={`keep-${c.key}`}
        checked={!skipped.has(c.key)}
        onChange={e => set([c], e.target.checked)}
      />
      <b>{c.name}</b>
      <small>
        {c.learn.length} {c.learn.length === 1 ? 'line' : 'lines'}
      </small>
    </label>
  );
  const group = (title: string, id: string, chapters: Chapter[]) => {
    const all = chapters.every(c => !skipped.has(c.key));
    return (
      chapters.length > 0 && (
        <section className="group">
          <div className="picks">
            <h2>{title}</h2>
            <button id={id} className="plain" onClick={() => set(chapters, !all)}>
              {all ? 'Clear' : 'Select all'}
            </button>
          </div>
          {chapters.map(row)}
        </section>
      )
    );
  };

  return (
    <main className="room preview">
      <header>
        <button id="back" className="plain" onClick={back}>
          Cancel
        </button>
        <h1>{study.title}</h1>
        {study.author && <p>By {study.author}</p>}
      </header>
      <Choice
        id="side"
        label="I play"
        value={side}
        onChange={setSide}
        options={[
          ['white', 'White'],
          ['black', 'Black'],
        ]}
      />
      <div className="groups">
        {group(games.length ? 'Theory' : 'Chapters', 'all-theory', theory)}
        {group('Example games', 'all-games', games)}
        {!study.chapters.length && <p>There are no moves for {side === 'white' ? 'White' : 'Black'} in this study.</p>}
        {study.problems.length > 0 && (
          <details>
            <summary>
              {study.problems.length} {study.problems.length === 1 ? "part can't" : "parts can't"} be used
            </summary>
            <ul>
              {study.problems.slice(0, 20).map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className="dock">
        <button id="add" className="go" disabled={!lines} onClick={() => add(side, [...skipped])}>
          {old ? 'Save changes' : 'Add to my studies'}
          <small>
            {lines
              ? `${kept.length} ${kept.length === 1 ? 'chapter' : 'chapters'}, ${lines} ${lines === 1 ? 'line' : 'lines'}`
              : 'Pick at least one chapter'}
          </small>
        </button>
      </div>
    </main>
  );
}
