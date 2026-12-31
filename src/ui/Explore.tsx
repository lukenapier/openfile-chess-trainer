import { INITIAL_FEN } from 'chessops/fen';
import { useEffect, useState } from 'react';
import { moveText, positionKey, stepFromUci, type Line, type Step } from '../core/lines';
import { isDue, type Memory } from '../core/memory';
import {
  addPath,
  below,
  leaveOut,
  linesFrom,
  mainAt,
  makeMain,
  openingAt,
  openingOf,
  places,
  removeMove,
  START,
  writeNote,
  type Repertoire,
} from '../core/repertoire';
import type { Settings } from '../core/store';
import { BoardView } from './BoardView';
import { moveUci, optionArrow, positionAt, studyShapes } from './board';
import { MoveBox } from './MoveBox';
import { buzz, sound } from './sound';

interface Props {
  rep: Repertoire;
  save: (rep: Repertoire) => void;
  undo?: () => void;
  memory: Record<string, Memory>;
  settings: Settings;
  drill: (lines: Line[]) => void;
  /** The moves on the board, kept by the app so a drill can come back to them. */
  path: Step[];
  setPath: (path: Step[]) => void;
  back: () => void;
}

/** Walk through the repertoire on a board, and change it by playing moves. */
export function Explore({ rep, save, undo, memory, settings, drill, path, setPath, back }: Props) {
  const [forward, setForward] = useState<Step[]>([]);
  const [writing, setWriting] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  /** Showing the whole of a long note. */
  const [reading, setReading] = useState(false);
  const all = places(rep);
  const now = Date.now();

  const line = { startFen: INITIAL_FEN, steps: path };
  const keys = [START, ...path.map(s => positionKey(s.fen))];
  // How much of what's on the board is in the repertoire already.
  let known = 0;
  while (known < path.length && all.get(keys[known])?.branches.some(b => b.step.uci === path[known].uci)) known++;
  const pending = path.slice(known);
  const key = keys[path.length];
  const fen = path.at(-1)?.fen ?? INITIAL_FEN;
  const mine = positionAt(fen).turn === rep.side;
  const branches = pending.length ? [] : (all.get(key)?.branches ?? []);
  const main = branches.find(b => !b.move.off);

  const last = path.at(-1);
  const came = pending.length || !last ? undefined : all.get(keys[path.length - 1])?.branches.find(b => b.step.uci === last.uci);
  const long = (came?.move.note.length ?? 0) > 150;
  const users = last?.color === rep.side;
  // Would adding what's on the board change a move they've already settled on?
  const against = pending.flatMap(step => {
    const ply = path.indexOf(step);
    const settled = step.color === rep.side ? mainAt(rep, keys[ply]) : undefined;
    return settled && settled.step.uci !== step.uci ? [settled.step] : [];
  })[0];

  // Their replies are listed below, so those arrows give way to any the study drew.
  const drawn = studyShapes(came?.step.shapes ?? []);
  const arrows = branches.slice(0, 8).map(b => optionArrow(b.step, !b.move.off));
  const shapes = mine || !drawn.length ? [...drawn, ...arrows] : drawn;

  const go = (steps: Step[]) => {
    setPath(steps);
    setWriting(null);
    setRemoving(false);
    setReading(false);
  };
  const play = (step: Step) => {
    sound.move(1, 0, step.capture);
    buzz(settings.vibration, 9);
    setForward(old => (old[0]?.uci === step.uci ? old.slice(1) : []));
    go([...path, step]);
  };
  /** What the forward button plays: back over old ground, or the main line. */
  const onward = (forward[0] ?? main?.step ?? branches[0]?.step) as Step | undefined;
  const step = (by: -1 | 1) => {
    if (by < 0 && path.length) {
      setForward([path.at(-1)!, ...forward]);
      go(path.slice(0, -1));
    } else if (by > 0) {
      if (onward) play(onward);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const onMove = (from: Parameters<typeof moveUci>[1], to: Parameters<typeof moveUci>[2]) => {
    const uci = moveUci(fen, from, to, branches.find(b => b.step.from === from && b.step.to === to)?.step);
    const made = branches.find(b => b.step.uci === uci)?.step ?? stepFromUci(positionAt(fen), uci, { note: '', shapes: [] });
    if (made) play(made);
  };

  const onwards = pending.length ? [] : linesFrom(rep, key);
  const isKnown = (card: string) => !!memory[card] && !isDue(memory[card], now);
  const strength = (to: string) => {
    const { moves, known: good } = below(rep, to, isKnown);
    return moves ? { moves, share: good / moves } : undefined;
  };
  const opening = openingAt(key) ?? openingOf(path);
  const heading = last ? moveText(line, path.length - 1) : 'Starting position';
  const side = rep.side === 'white' ? 'White' : 'Black';

  return (
    <main className="train explore">
      <BoardView
        fen={fen}
        last={last}
        side={rep.side}
        shapes={shapes}
        motion={settings.motion}
        onMove={onMove}
      />
      <div className="lesson">
        <p className="where">{opening ?? `${side} repertoire`}</p>
        <div className="note" key={key} tabIndex={0}>
          <h1>{heading}</h1>
          {path.length > 1 && <p className="quiet trail">{moveText({ ...line, steps: path.slice(0, -1) }, Math.max(0, path.length - 9))}</p>}
          {came?.move.note && writing === null && (
            <p className={long && !reading ? 'clip' : undefined}>
              {came.move.note}
            </p>
          )}
          {long && writing === null && (
            <button id="read-on" className="plain" onClick={() => setReading(!reading)}>
              {reading ? 'Show less' : 'Read all of it'}
            </button>
          )}

          {pending.length > 0 ? (
            <div className="fresh">
              <p>
                <b>{pending.length === 1 ? `${heading} isn’t` : `The last ${pending.length} moves aren’t`} in your repertoire yet.</b>
                {against && ` You play ${against.san} there now.`}
              </p>
              <button id="add-moves" className="go" onClick={() => save(addPath(rep, path, true))}>
                {against ? `Switch from ${against.san}` : 'Add to my repertoire'}
              </button>
              {against && (
                <button id="add-alternate" className="second" onClick={() => save(addPath(rep, path, false))}>
                  Keep {against.san}, save this as an alternate
                </button>
              )}
            </div>
          ) : (
            <>
              <h2>{mine ? 'Your move' : branches.length ? 'They might play' : 'Their move'}</h2>
              {!branches.length && <p className="quiet">{mine ? 'You have no answer here yet. Play one on the board.' : 'Nothing prepared past here. Play a move on the board to add it.'}</p>}
              <ul className="branches">
                {[...branches]
                  .sort((a, b) => Number(!!a.move.off) - Number(!!b.move.off))
                  .map(b => {
                    const answer = mine ? undefined : mainAt(rep, b.to);
                    const s = b.move.off ? undefined : strength(b.to);
                    const own = mine && !b.move.off && isKnown(b.step.card);
                    return (
                      <li key={b.step.uci}>
                        <button data-uci={b.step.uci} className={b.move.off ? 'off' : mine ? 'main' : undefined} onClick={() => play(b.step)}>
                          <b>{b.step.san}</b>
                          <em>
                            {b.move.off
                              ? mine
                                ? 'Alternate'
                                : 'Not drilled'
                              : mine
                                ? own
                                  ? 'Known'
                                  : 'You play this'
                                : answer
                                  ? `You answer ${answer.step.san}`
                                  : 'No answer yet'}
                          </em>
                          {s && (
                            <i title={`${Math.round(s.share * 100)}% of ${s.moves} moves known`}>
                              <i style={{ width: `${s.share * 100}%` }} />
                            </i>
                          )}
                        </button>
                      </li>
                    );
                  })}
              </ul>
              {onwards.length > 0 && (
                <button id="drill-here" className="second" onClick={() => drill(onwards)}>
                  Hammer from here
                  <small>
                    {onwards.length} {onwards.length === 1 ? 'line' : 'lines'}
                  </small>
                </button>
              )}
              {came && last && (
                <div className="edit">
                  {came.move.off && (
                    <button id="make-main" className="plain" onClick={() => save(users ? makeMain(rep, keys[path.length - 1], last.uci) : leaveOut(rep, keys[path.length - 1], last.uci, false))}>
                      {users ? 'Make this my move' : 'Drill this reply'}
                    </button>
                  )}
                  {!came.move.off && !users && (
                    <button id="leave-out" className="plain" onClick={() => save(leaveOut(rep, keys[path.length - 1], last.uci, true))}>
                      Don’t drill this reply
                    </button>
                  )}
                  {writing === null && (
                    <button id="write" className="plain" onClick={() => setWriting(came.move.note)}>
                      {came.move.note ? 'Edit note' : 'Add a note'}
                    </button>
                  )}
                  <button
                    id="remove-move"
                    className="plain"
                    onClick={() => {
                      if (!removing) return setRemoving(true);
                      save(removeMove(rep, keys[path.length - 1], last.uci));
                      setForward([]);
                      go(path.slice(0, -1));
                    }}
                  >
                    {removing ? `Tap again to remove ${last.san} and what follows` : 'Remove'}
                  </button>
                </div>
              )}
              {writing !== null && last && (
                <form
                  className="writing"
                  onSubmit={e => {
                    e.preventDefault();
                    save(writeNote(rep, keys[path.length - 1], last.uci, writing.trim()));
                    setWriting(null);
                  }}
                >
                  <textarea id="note-text" className="field" aria-label={`Note on ${last.san}`} rows={3} autoFocus value={writing} onChange={e => setWriting(e.target.value)} />
                  <button id="save-note" className="second">
                    Save note
                  </button>
                </form>
              )}
            </>
          )}
          {undo && (
            <button id="undo" className="plain" onClick={undo}>
              Undo the last change
            </button>
          )}
        </div>
      </div>
      {settings.typedMoves && writing === null && <MoveBox fen={fen} ready play={onMove} />}
      <nav className="ended">
        <button id="back" onClick={back}>
          Done
        </button>
        <button id="step-back" disabled={!path.length} onClick={() => step(-1)}>
          Back
        </button>
        <button id="step-next" className="main" disabled={!onward} onClick={() => step(1)}>
          {onward ? `Play ${onward.san}` : 'End of line'}
        </button>
      </nav>
    </main>
  );
}
