import type { Api } from '@lichess-org/chessground/api';
import type { Key } from '@lichess-org/chessground/types';
import type { Color } from 'chessops/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Line, ParsedPgn } from '../core/lines';
import type { Settings } from '../core/store';
import type { ChangeSettings } from './App';
import { createBoard, moveUci, playArrow, showPosition, studyShapes } from './board';
import { readingOrder } from './LearnRoom';
import { buzz, sound } from './sound';
import { canSpeak, hush, speak } from './voice';

/** Opponent moves with nothing to read first play themselves after this long. */
const AUTO_MS = 550;

interface Props {
  study: ParsedPgn;
  line: Line;
  go: (line: Line) => void;
  side: Color;
  settings: Settings;
  change: ChangeSettings;
  learned: Set<string>;
  markLearned: (key: string) => void;
  hammer: (lines: Line[]) => void;
  exit: () => void;
}

/** Notes often cite games by link; make those tappable. */
function NoteText({ text }: { text: string }) {
  return text.split(/(https?:\/\/\S+)/).map((part, i) =>
    i % 2 ? (
      <a key={i} href={part} target="_blank" rel="noreferrer">
        {part.replace(/^https?:\/\//, '')}
      </a>
    ) : (
      part
    ),
  );
}

export function Learn(props: Props) {
  const { study, line, go, side, settings, change, learned, markLearned, hammer, exit } = props;
  const chapter = study.chapters.find(c => c.learn.includes(line))!;
  const place = chapter.learn.indexOf(line);
  const order = useMemo(() => readingOrder(study), [study]);
  const following = order[order.indexOf(line) + 1] as Line | undefined;
  const steps = useMemo(() => [...line.steps, ...line.tail], [line]);

  const [at, setAt] = useState({ line, ply: 0, stepping: false });
  // A new line starts from its first move without a flash of the old one's position.
  const ply = at.line === line ? at.ply : 0;
  const stepping = at.line === line && at.stepping;
  const [message, setMessage] = useState('');
  const boardEl = useRef<HTMLDivElement>(null);
  const noteEl = useRef<HTMLDivElement>(null);
  const board = useRef<Api>(null);

  const shown = ply ? steps[ply - 1] : undefined;
  const next = steps[ply] as (typeof steps)[number] | undefined;
  const { note, shapes } = shown ?? chapter.intro;
  const usersTurn = next?.color === side;
  const done = !next;
  // Two lines often open the same way; offer to jump to where this one is new.
  const shared = useMemo(() => {
    const previous = chapter.learn[place - 1];
    if (!previous) return 0;
    const before = [...previous.steps, ...previous.tail];
    let n = 0;
    while (n < steps.length && steps[n].uci === before[n]?.uci) n++;
    return Math.min(n, steps.length - 1);
  }, [chapter, place, steps]);

  const move = (to: number, back = false) => {
    if (to < 0 || to > steps.length) return;
    setMessage('');
    setAt({ line, ply: to, stepping: back });
    const step = steps[to - 1];
    if (back || !step) return;
    if (step.color === side) sound.move(Math.ceil(to / 2), 0, step.capture);
    else sound.reply(step.capture);
  };

  const live = useRef({ onMove: (_from: Key, _to: Key) => {} });
  live.current.onMove = (from, to) => {
    if (!next || !usersTurn) return;
    const fen = shown?.fen ?? line.startFen;
    if (moveUci(fen, from, to, next) === next.uci) {
      buzz(settings.vibration, 9);
      move(ply + 1);
    } else {
      sound.miss();
      setMessage(`This line plays ${next.san}. Follow the arrow.`);
      draw();
    }
  };

  function draw() {
    const cg = board.current;
    if (!cg) return;
    showPosition(cg, shown?.fen ?? line.startFen, shown, usersTurn ? side : undefined, usersTurn, settings.motion);
    cg.setAutoShapes([...studyShapes(shapes), ...(next && usersTurn ? [playArrow(next)] : [])]);
  }

  useEffect(() => {
    const cg = createBoard(boardEl.current!, side, (from, to) => live.current.onMove(from, to));
    board.current = cg;
    const resize = new ResizeObserver(() => cg.redrawAll());
    resize.observe(boardEl.current!);
    return () => {
      resize.disconnect();
      cg.destroy();
      boardEl.current?.replaceChildren();
      hush();
    };
  }, [side]);

  useEffect(() => {
    draw();
    noteEl.current?.scrollTo(0, 0);
    if (done) markLearned(line.key);
    // Never move on while there's something to read, or straight after stepping back.
    if (!next || usersTurn || note || stepping) return;
    const timer = setTimeout(() => move(ply + 1), AUTO_MS);
    return () => clearTimeout(timer);
  }, [line, ply, stepping]);

  // Every note is read every time, including ones an earlier line already covered.
  useEffect(() => {
    if (settings.readAloud && note) speak(note);
    else hush();
  }, [line, ply, settings.readAloud]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') move(ply - 1, true);
      else if (e.key === 'ArrowRight') move(ply + 1);
      else if (e.key === 'Escape') exit();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const number = shown ? `${shown.fen.split(' ')[5]}` : '';
  const heading = !shown
    ? chapter.name
    : shown.color === 'white'
      ? `${number}. ${shown.san}`
      : `${Number(number) - 1}… ${shown.san}`;

  return (
    <main className="train learn-room">
      <div className="frame">
        <div className="board" ref={boardEl} />
      </div>

      <div className="lesson">
        <div className="where">
          <p>
            {study.chapters.length > 1 && shown ? `${chapter.name} · ` : ''}Line {place + 1} of {chapter.learn.length}
            {learned.has(line.key) && !done ? ' · read before' : ''}
          </p>
          {canSpeak && (
            <button id="read-aloud" aria-pressed={settings.readAloud} onClick={() => change({ readAloud: !settings.readAloud })}>
              Voice {settings.readAloud ? 'on' : 'off'}
            </button>
          )}
        </div>
        <i className="bar">
          <i style={{ width: `${(100 * ply) / steps.length}%` }} />
        </i>
        <div className="note" ref={noteEl} tabIndex={0} aria-live="polite">
          <h1>{heading}</h1>
          {note && (
            <p>
              <NoteText text={note} />
            </p>
          )}
          {!note && usersTurn && <p className="quiet">Play {next.san}.</p>}
          {!note && done && <p className="quiet">That's the whole line.</p>}
          {message && (
            <p className="nudge" role="status">
              {message}
            </p>
          )}
          {!shown && shared > 2 && (
            <button id="skip-shared" className="plain" onClick={() => move(shared)}>
              Skip to where this line is new
            </button>
          )}
        </div>
      </div>

      {done ? (
        <nav className="ended">
          <button id="again" onClick={() => move(0, true)}>
            Again
          </button>
          <button id="hammer-this" onClick={() => hammer([line])}>
            Hammer it
          </button>
          <button id="next-line" className="main" onClick={() => (following ? go(following) : exit())}>
            {following ? 'Next line' : 'Finish'}
          </button>
        </nav>
      ) : (
        <nav className="ended">
          <button id="exit" onClick={exit}>
            Exit
          </button>
          <button id="step-back" disabled={!ply} onClick={() => move(ply - 1, true)}>
            Back
          </button>
          <button id="step-next" className="main" onClick={() => move(ply + 1)}>
            {usersTurn ? `Play ${next.san}` : 'Continue'}
          </button>
        </nav>
      )}
    </main>
  );
}
