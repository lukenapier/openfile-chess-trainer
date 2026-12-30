import { useDeferredValue, useMemo, useState } from 'react';
import type { SavedStudy } from '../core/library';
import { linesFromPgn } from '../core/lines';
import type { Progress } from '../core/mastery';
import { fetchStudy, studyId } from '../core/notes';
import { loadStarter, STARTER } from '../core/starter';

const lineup = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];

interface Props {
  studies: SavedStudy[];
  learned: Set<string>;
  progress: Record<string, Progress>;
  keepGoing: () => void;
  openStudy: (id: string) => void;
  preview: (pgn: string) => void;
}

const playable = (pgn: string) =>
  linesFromPgn(pgn, 'white').lines.length > 0 || linesFromPgn(pgn, 'black').lines.length > 0;

export function Home({ studies, learned, progress, keepGoing, openStudy, preview }: Props) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'starter' | 'link' | null>(null);
  const [error, setError] = useState<{ from: 'starter' | 'link'; text: string } | null>(null);
  const settled = useDeferredValue(text);
  const link = studyId(settled);
  const usable = useMemo(() => !!settled.trim() && !studyId(settled) && playable(settled), [settled]);
  const latest = studies[0] as SavedStudy | undefined;
  const hasStarter = studies.some(s => s.id.startsWith(STARTER.id));

  const load = async (from: 'starter' | 'link', get: () => Promise<string>) => {
    setBusy(from);
    setError(null);
    try {
      const pgn = await get();
      if (!playable(pgn)) throw new Error('That study has no moves to play.');
      preview(pgn);
    } catch (e) {
      setError({ from, text: e instanceof Error ? e.message : 'Something went wrong. Try again.' });
      setBusy(null);
    }
  };
  const readFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setText(await file.text());
      setError(null);
    } catch {
      setError({ from: 'link', text: "That file couldn't be read." });
    }
  };
  const problem =
    error?.from === 'link' ? error.text : settled.trim() && !link && !usable ? 'There are no chess moves in that text.' : '';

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
          <button id="keep-going" className="go" onClick={keepGoing}>
            Keep going
            <small>
              {latest.room === 'learn' ? 'Learn' : 'Hammer'} · {latest.title}
            </small>
          </button>
        )}
        {latest && (
          <div className="shelfful">
            <h2>My studies</h2>
            <ul>
              {studies.map(s => {
                const read = s.learnKeys.filter(k => learned.has(k)).length;
                const reps = s.drillIds.reduce((sum, id) => sum + (progress[id]?.reps ?? 0), 0);
                return (
                  <li key={s.id}>
                    <button className="book" onClick={() => openStudy(s.id)}>
                      <i className={`piece pawn ${s.side}`} aria-hidden="true" />
                      <b>{s.title}</b>
                      <small>
                        {s.side === 'white' ? 'White' : 'Black'} · {read} of {s.learnKeys.length} read · {reps}{' '}
                        {reps === 1 ? 'rep' : 'reps'}
                      </small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {!hasStarter && (
          <button
            id="starter"
            className={latest ? 'plain' : 'go'}
            disabled={!!busy}
            onClick={() => void load('starter', loadStarter)}
          >
            {busy === 'starter' ? 'Loading…' : latest ? `Add ${STARTER.name}` : `Start with ${STARTER.name}`}
            {!latest && <small>A Lichess study by {STARTER.author}</small>}
          </button>
        )}
        {error?.from === 'starter' && (
          <p className="status" role="alert">
            {error.text}
          </p>
        )}
      </section>

      <section className="paste">
        <h2>Add a study</h2>
        <p>Paste a Lichess study link, or the PGN from a study's share tab.</p>
        <label htmlFor="pgn">Study link or PGN</label>
        <textarea
          id="pgn"
          rows={4}
          value={text}
          onChange={e => {
            setText(e.target.value);
            setError(null);
          }}
          placeholder="https://lichess.org/study/…"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <label className="file">
          or choose a .pgn file
          <input id="pgn-file" type="file" accept=".pgn,.txt" onChange={e => void readFile(e.target.files?.[0])} />
        </label>
        <p className="status" role="status">
          {problem}
        </p>
        <button
          id="load"
          className="go"
          disabled={(!usable && !link) || settled !== text || !!busy}
          onClick={() => (link ? void load('link', () => fetchStudy(link)) : preview(text))}
        >
          {busy === 'link' ? 'Loading…' : 'Preview'}
        </button>
      </section>
    </main>
  );
}
