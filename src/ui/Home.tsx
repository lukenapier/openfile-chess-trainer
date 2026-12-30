import type { Color } from 'chessops/types';
import { useDeferredValue, useMemo, useState } from 'react';
import { linesFromPgn, type ParsedPgn } from '../core/lines';
import { fetchStudy, studyId } from '../core/notes';
import { loadStarter, STARTER } from '../core/starter';
import { Choice } from './controls';

const lineup = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];

interface Props {
  study: ParsedPgn | null;
  room: 'learn' | 'hammer';
  keepGoing: () => void;
  openStudy: () => void;
  open: (pgn: string, side: Color) => void;
}

export function Home({ study, room, keepGoing, openStudy, open }: Props) {
  const [text, setText] = useState('');
  const [side, setSide] = useState<Color>('white');
  const [busy, setBusy] = useState<'starter' | 'link' | null>(null);
  const [error, setError] = useState<{ from: 'starter' | 'link'; text: string } | null>(null);
  const settled = useDeferredValue(text);
  const link = studyId(settled);
  const found = useMemo(
    () => (settled.trim() && !studyId(settled) ? linesFromPgn(settled, side) : null),
    [settled, side],
  );
  const count = found?.lines.length ?? 0;
  const onStarter = !!study?.url.endsWith(STARTER.id);

  const load = async (from: 'starter' | 'link', get: () => Promise<string>, as: Color) => {
    setBusy(from);
    setError(null);
    try {
      const pgn = await get();
      if (!linesFromPgn(pgn, as).lines.length) throw new Error('That study has no moves to play for this side.');
      open(pgn, as);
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
    error?.from === 'link'
      ? error.text
      : found && !count
        ? (found.problems[0] ?? `No moves for ${side === 'white' ? 'White' : 'Black'} found in that text.`)
        : '';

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
        {study && (
          <>
            <button id="keep-going" className="go" onClick={keepGoing}>
              Keep going
              <small>
                {room === 'learn' ? 'Learn' : 'Hammer'} · {study.title}
              </small>
            </button>
            <button id="open-study" className="plain" onClick={openStudy}>
              Open the study
            </button>
          </>
        )}
        {!onStarter && (
          <button
            id="starter"
            className={study ? 'plain' : 'go'}
            disabled={!!busy}
            onClick={() => void load('starter', loadStarter, STARTER.side)}
          >
            {busy === 'starter' ? 'Loading…' : study ? `Switch to ${STARTER.name}` : `Start with ${STARTER.name}`}
            {!study && <small>A Lichess study by {STARTER.author}</small>}
          </button>
        )}
        {error?.from === 'starter' && (
          <p className="status" role="alert">
            {error.text}
          </p>
        )}
      </section>

      <section className="paste">
        <h2>Load something else</h2>
        <p>Paste a Lichess study link, or the PGN from a study's share tab.</p>
        <label htmlFor="pgn">Study link or PGN</label>
        <textarea
          id="pgn"
          rows={5}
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
        <p className="status" role="status">
          {problem}
        </p>
        <button
          id="load"
          className="go"
          disabled={(!count && !link) || settled !== text || !!busy}
          onClick={() => (link ? void load('link', () => fetchStudy(link), side) : open(text, side))}
        >
          {busy === 'link' ? 'Loading…' : link ? 'Load study' : count ? `Load ${count} ${count === 1 ? 'line' : 'lines'}` : 'Load'}
        </button>
      </section>
    </main>
  );
}
