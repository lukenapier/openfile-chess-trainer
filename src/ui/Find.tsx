import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { linesFromPgn } from '../core/lines';
import { account, fetchStudiesBy, fetchStudy, Refused, signOut, startSignIn, type StudyListing } from '../core/lichess';
import { studyId } from '../core/notes';
import { browseLichess, canSignIn, isApp, openSignIn, returnAddress } from './platform';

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

/** Which part of the page an error belongs to. */
type Place = 'text' | 'name' | 'mine';

interface Props {
  /** A link that arrived from outside the app, such as Android's share menu. */
  shared: string;
  /** Why the last sign-in didn't work, if it didn't. */
  problem: string;
  preview: (pgn: string) => void;
  back: () => void;
}

export function Find({ shared, problem: signInProblem, preview, back }: Props) {
  const [text, setText] = useState(shared);
  const [name, setName] = useState('');
  const [found, setFound] = useState<{ name: string; studies: StudyListing[] } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<{ at: Place; text: string; signIn?: string } | null>(null);
  const [me, setMe] = useState(account);
  const [mine, setMine] = useState<StudyListing[] | null>(null);
  const settled = useDeferredValue(text);
  const link = studyId(settled);
  const usable = useMemo(() => !!settled.trim() && !studyId(settled) && playable(settled), [settled]);

  const load = async (id: string, at: Place) => {
    setBusy(id);
    setError(null);
    try {
      const pgn = await fetchStudy(id);
      if (!playable(pgn)) throw new Error('That study has no moves to play.');
      preview(pgn);
    } catch (e) {
      setError({ at, text: words(e), signIn: e instanceof Refused && e.signIn && canSignIn ? id : undefined });
      setBusy('');
      setMe(account());
    }
  };
  const signIn = async (id?: string) => {
    openSignIn(await startSignIn(await returnAddress(), id ? `https://lichess.org/study/${id}` : ''));
  };
  const listMine = async () => {
    if (!me) return;
    setBusy('mine');
    setError(null);
    try {
      setMine(await fetchStudiesBy(me.username));
    } catch (e) {
      setError({ at: 'mine', text: words(e) });
    }
    setMe(account());
    setBusy('');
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
        {error?.signIn && (
          <button id="sign-in-for" className="second" onClick={() => void signIn(error.signIn)}>
            Sign in with Lichess
          </button>
        )}
        <button id="load" className="go" disabled={(!usable && !link) || settled !== text || !!busy} onClick={() => (link ? void load(link, 'text') : preview(text))}>
          {link && busy === link ? 'Loading…' : 'Preview'}
        </button>
      </section>

      {canSignIn && (
        <section>
          <h2>Your Lichess studies</h2>
          {me ? (
            <>
              <p>Signed in as {me.username}. Private studies you’re a member of will load too.</p>
              <div className="row">
                <button id="my-studies" className="second" disabled={!!busy} onClick={() => void listMine()}>
                  {busy === 'mine' ? 'Looking…' : 'Show my studies'}
                </button>
                <button
                  id="sign-out"
                  className="second"
                  onClick={() => {
                    signOut();
                    setMe(null);
                    setMine(null);
                  }}
                >
                  Sign out
                </button>
              </div>
            </>
          ) : (
            <>
              <p>Sign in to load your private studies, and ones shared with you. Openfile can only read studies, and never sees your password.</p>
              <button id="sign-in" className="second" onClick={() => void signIn()}>
                Sign in with Lichess
              </button>
            </>
          )}
          <p className="status" role="status">
            {error?.at === 'mine' ? error.text : signInProblem}
            {mine && !mine.length && 'You have no studies on Lichess yet.'}
          </p>
          <ul>
            {mine?.map(s => (
              <li key={s.id}>
                <button disabled={!!busy} onClick={() => void load(s.id, 'mine')}>
                  {busy === s.id ? 'Loading…' : s.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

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
