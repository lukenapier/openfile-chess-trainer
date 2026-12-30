import type { Color } from 'chessops/types';
import { useDeferredValue, useMemo, useState } from 'react';
import { linesFromPgn } from '../core/lines';
import { Choice } from './controls';

const lineup = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];

interface Props {
  saved: { title: string; picked: number; reps: number } | null;
  keepGoing: () => void;
  openSaved: () => void;
  open: (pgn: string, side: Color) => void;
}

export function Home({ saved, keepGoing, openSaved, open }: Props) {
  const [pgn, setPgn] = useState('');
  const [side, setSide] = useState<Color>('white');
  const [fileError, setFileError] = useState('');
  const settled = useDeferredValue(pgn);
  const found = useMemo(() => (settled.trim() ? linesFromPgn(settled, side) : null), [settled, side]);
  const count = found?.lines.length ?? 0;

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPgn(await file.text());
      setFileError('');
    } catch {
      setFileError("That file couldn't be read.");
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

      {saved && (
        <section className="again">
          <button id="keep-going" className="go" onClick={keepGoing}>
            Keep going
            <small>
              {saved.title} · {saved.picked} {saved.picked === 1 ? 'line' : 'lines'} · {saved.reps} reps
            </small>
          </button>
          <button id="open-saved" className="plain" onClick={openSaved}>
            Lines and options
          </button>
        </section>
      )}

      <section className="paste">
        <h2>{saved ? 'Load something else' : 'Load your first lines'}</h2>
        <p>
          On a Lichess study, open the share tab and copy the study PGN. Every variation becomes its own line.
        </p>
        <label htmlFor="pgn">PGN</label>
        <textarea
          id="pgn"
          rows={6}
          value={pgn}
          onChange={e => setPgn(e.target.value)}
          placeholder="1. e4 e5 2. Nf3 Nc6 3. c3 …"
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
          {fileError ||
            (found && !count
              ? (found.problems[0] ?? `No moves for ${side === 'white' ? 'White' : 'Black'} found in that text.`)
              : '')}
        </p>
        <button id="load" className="go" disabled={!count || settled !== pgn} onClick={() => open(pgn, side)}>
          {count ? `Load ${count} ${count === 1 ? 'line' : 'lines'}` : 'Load lines'}
        </button>
      </section>
    </main>
  );
}
