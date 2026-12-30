import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { linesFromPgn } from '../core/lines';
import { browseLichess, isApp } from './platform';
import { fetchStudiesBy, fetchStudy, studyId, type StudyListing } from '../core/notes';

const openings = ['Ponziani', 'Italian Game', 'Ruy Lopez', 'London System', 'Queen’s Gambit', 'Sicilian Defense', 'Caro-Kann', 'French Defense', 'King’s Indian'];

const places: [string, string][] = [
  ['Popular', 'https://lichess.org/study/all/popular'],
  ['Staff picks', 'https://lichess.org/study/staff-picks'],
  ['Newest', 'https://lichess.org/study/all/newest'],
  ...openings.map((o): [string, string] => [o, `https://lichess.org/study/search?q=${encodeURIComponent(o.replace('’', "'"))}`]),
];

const playable = (pgn: string) =>
  linesFromPgn(pgn, 'white').lines.length > 0 || linesFromPgn(pgn, 'black').lines.length > 0;
const words = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

interface Props {
  /** A link that arrived from outside the app, such as Android's share menu. */
  shared: string;
  preview: (pgn: string) => void;
  back: () => void;
}

export function Find({ shared, preview, back }: Props) {
  const [text, setText] = useState(shared);
  const [name, setName] = useState('');
  const [found, setFound] = useState<{ name: string; studies: StudyListing[] } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<{ at: 'text' | 'name'; text: string } | null>(null);
  const settled = useDeferredValue(text);
  const link = studyId(settled);
  const usable = useMemo(() => !!settled.trim() && !studyId(settled) && playable(settled), [settled]);

  const load = async (id: string, at: 'text' | 'name') => {
    setBusy(id);
    setError(null);
    try {
      const pgn = await fetchStudy(id);
      if (!playable(pgn)) throw new Error('That study has no moves to play.');
      preview(pgn);
    } catch (e) {
      setError({ at, text: words(e) });
      setBusy('');
    }
  };
  useEffect(() => {
    const id = studyId(shared);
    if (id) void load(id, 'text');
  }, [shared]);

  const browse = async (url: string) => {
    const id = await browseLichess(url);
    if (id) await load(id, 'text');
  };
  const lookUp = async () => {
    const wanted = name.trim();
    if (!wanted) return;
    setBusy('name');
    setError(null);
    setFound(null);
    try {
      setFound({ name: wanted, studies: await fetchStudiesBy(wanted) });
    } catch (e) {
      setError({ at: 'name', text: words(e) });
    }
    setBusy('');
  };
  const readFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setText(await file.text());
      setError(null);
    } catch {
      setError({ at: 'text', text: "That file couldn't be read." });
    }
  };
  const problem =
    error?.at === 'text' ? error.text : settled.trim() && !link && !usable ? 'There are no chess moves in that text.' : '';

  return (
    <main className="room find">
      <header>
        <button id="back" className="plain" onClick={back}>
          Home
        </button>
        <h1>Add a study</h1>
      </header>

      <section className="paste">
        <label htmlFor="pgn">Study link or PGN</label>
        <textarea
          id="pgn"
          rows={3}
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
          <input id="pgn-file" type="file" accept={isApp ? undefined : '.pgn,.txt,application/x-chess-pgn'} onChange={e => void readFile(e.target.files?.[0])} />
        </label>
        <p className="status" role="status">
          {problem}
        </p>
        <button id="load" className="go" disabled={(!usable && !link) || settled !== text || !!busy} onClick={() => (link ? void load(link, 'text') : preview(text))}>
          {link && busy === link ? 'Loading…' : 'Preview'}
        </button>
      </section>

      <section>
        <h2>Browse Lichess</h2>
        <p>
          {isApp
            ? 'Open any study, then tap Import this study.'
            : 'These open Lichess’s own search. Copy a study’s link there and paste it above.'}
        </p>
        <div className="row">
          {places.map(([name, url]) =>
            isApp ? (
              <button key={name} className="second" disabled={!!busy} onClick={() => void browse(url)}>
                {name}
              </button>
            ) : (
              <a key={name} className="second" href={url} target="_blank" rel="noreferrer">
                {name}
              </a>
            ),
          )}
        </div>
      </section>

      <section>
        <h2>Studies by a player</h2>
        <form
          className="ask"
          onSubmit={e => {
            e.preventDefault();
            void lookUp();
          }}
        >
          <input id="player" className="field" aria-label="Lichess username" placeholder="Lichess username" value={name} onChange={e => setName(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <button id="look-up" disabled={!name.trim() || !!busy}>
            {busy === 'name' ? 'Looking…' : 'Look up'}
          </button>
        </form>
        <p className="status" role="status">
          {error?.at === 'name' && error.text}
          {found && !found.studies.length && `${found.name} has no public studies.`}
        </p>
        <ul>
          {found?.studies.map(s => (
            <li key={s.id}>
              <button disabled={!!busy} onClick={() => void load(s.id, 'name')}>
                {busy === s.id ? 'Loading…' : s.name}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
