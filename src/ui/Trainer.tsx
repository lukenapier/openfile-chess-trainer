import type { Key } from '@lichess-org/chessground/types';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Hammer, type HammerOptions } from '../core/hammer';
import { moveText, type Line, type Step } from '../core/lines';
import { autoHint, mastery, type Progress } from '../core/mastery';
import type { Memory, Outcome } from '../core/memory';
import { isSpotLine } from '../core/spots';
import type { ReplySpeed, Settings } from '../core/store';
import type { ChangeSettings } from './App';
import { createBoard, lichessBoard, moveUci, playArrow, showPosition } from './board';
import { burst } from './burst';
import { Feel, Level } from './controls';
import { MoveBox } from './MoveBox';
import { buzz, sound } from './sound';

const REPLY_MS: Record<ReplySpeed, number> = { instant: 0, quick: 170, steady: 480 };
/** The final position stays up this long. The spec allows half a second at most. */
const NEXT_REP_MS = 340;

interface Props {
  /** Shown when the session ends. */
  title: string;
  lines: Line[];
  /** Every line in play, so other study moves can be recognised. */
  known: Line[];
  order: HammerOptions['order'];
  settings: Settings;
  change: ChangeSettings;
  progress: Record<string, Progress>;
  memory: Record<string, Memory>;
  /** After each rep, or on leaving part way: how every move played went. `outcome` is missing if it wasn't finished. */
  record: (line: Line, moves: [card: string, outcome: Outcome][], outcome?: Outcome) => void;
  exit: () => void;
}

export function Trainer(props: Props) {
  const { title, lines, known, order, settings, change, progress, exit } = props;
  const recalling = order === 'recall';
  const [hammer] = useState(
    () =>
      new Hammer(lines, known, {
        target: recalling ? 0 : settings.target,
        // Recalling a line means all of it, from the first move.
        fromBranch: !recalling && settings.fromBranch,
        order,
      }),
  );
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [panel, setPanel] = useState<'done' | 'options' | null>(null);
  const [message, setMessage] = useState('');
  const [why, setWhy] = useState('');
  const [heard, setHeard] = useState('');
  /** How far into the line the board is showing, while looking back. */
  const [peeking, setPeeking] = useState<number | null>(null);
  const boardEl = useRef<HTMLDivElement>(null);
  const frameEl = useRef<HTMLDivElement>(null);
  const canvasEl = useRef<HTMLCanvasElement>(null);
  const countEl = useRef<HTMLElement>(null);
  // Timers and board callbacks outlive a render, so they read the latest props here.
  const live = useRef(props);
  live.current = props;
  const game = useRef<{ restart: () => void; hint: () => void; more: () => void; peek: (by: number) => void; type: (from: Key, to: Key) => void }>(null);

  useEffect(() => {
    const cg = createBoard(boardEl.current!, hammer.side, onUserMove);
    let timer = 0;
    let missed = false;
    let hinted = 0;
    let repMissed = false;
    let peek: number | null = null;
    // What the user knew coming in. Moves that are new to them are shown at first, whatever line they're in.
    const before = live.current.memory;
    const met = new Map<string, number>();
    /** The current rep's moves so far. */
    let moves: [string, Outcome][] = [];
    /** The app has shown some of the move being asked for. */
    let shown = false;
    const later = (ms: number, run: () => void) => {
      clearTimeout(timer);
      if (ms) timer = window.setTimeout(run, ms);
      else run();
    };
    const cleanReps = () => live.current.progress[hammer.line.id]?.clean ?? 0;

    function showShapes() {
      const step = hammer.usersTurn ? hammer.next : undefined;
      if (!step) return cg.setAutoShapes([]);
      // In recall, a new move is shown once and then asked for. Hammering eases off more slowly.
      const times = met.get(step.card) ?? 0;
      const auto =
        before[step.card] || isSpotLine(hammer.line) || !(recalling || live.current.settings.fadingHints)
          ? 'none'
          : recalling
            ? times
              ? 'none'
              : 'move'
            : autoHint(times);
      if (auto !== 'none') {
        hammer.aided = true;
        shown = true;
      }
      if (missed || hinted > 1 || auto === 'move') cg.setAutoShapes([playArrow(step)]);
      else if (hinted || auto === 'piece') cg.setAutoShapes([playArrow(step, false)]);
      else cg.setAutoShapes([]);
    }

    /** Makes the board match the session, whoever's turn it is. */
    function sync(last?: Step) {
      showPosition(
        cg,
        hammer.fen,
        last,
        hammer.finished ? undefined : hammer.side,
        hammer.usersTurn,
        live.current.settings.motion,
      );
      showShapes();
    }

    /** Notes how a move went, once it's been played. */
    function played(step: Step) {
      moves.push([step.card, missed ? 'missed' : shown || hinted ? 'helped' : 'recalled']);
      met.set(step.card, (met.get(step.card) ?? 0) + 1);
      shown = false;
    }

    function begin() {
      missed = false;
      hinted = 0;
      repMissed = false;
      moves = [];
      shown = false;
      stopPeeking();
      if (cg.state.orientation !== hammer.side) cg.set({ orientation: hammer.side });
      cg.cancelMove();
      cg.cancelPremove();
      const before = hammer.ply ? hammer.line.steps[hammer.ply - 1] : undefined;
      sync(before);
      redraw();
      if (!hammer.usersTurn) later(Math.max(REPLY_MS[live.current.settings.speed], 160), reply);
    }

    function reply() {
      const step = hammer.reply();
      if (!step) return;
      sound.reply(step.capture);
      setHeard(`${step.color === 'white' ? 'White' : 'Black'} plays ${step.san}. Your move.`);
      sync(step);
      if (cg.state.premovable.current) cg.playPremove();
    }

    function onUserMove(from: Key, to: Key) {
      const expected = hammer.next;
      if (!expected || !hammer.usersTurn) return sync();
      const result = hammer.play(moveUci(hammer.fen, from, to, expected));
      if (result.kind === 'correct') {
        played(result.step);
        missed = false;
        hinted = 0;
        setMessage('');
        setWhy('');
        sound.move(hammer.run, hammer.combo, result.step.capture);
        buzz(live.current.settings.vibration, result.step.capture ? 16 : 9);
        sync(result.step);
        ring(result.step.to);
        if (result.finished) finish(result.step);
        else later(REPLY_MS[live.current.settings.speed], reply);
      } else if (result.kind === 'also-good') {
        setMessage('That works too. This line goes another way.');
        sync(hammer.line.steps[hammer.ply - 1]);
      } else miss(result.expected);
      redraw();
    }

    function miss(expected: Step) {
      const rule = live.current.settings.onMistake;
      missed = true;
      repMissed = true;
      sound.miss();
      buzz(live.current.settings.vibration, [12, 40, 12]);
      setMessage(`The move is ${expected.san}.`);
      // Knowing why a move is right makes it stick better than seeing it again.
      setWhy(expected.note.split('\n')[0]);
      if (live.current.settings.motion)
        frameEl.current?.animate(
          [{ transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }],
          { duration: 150 },
        );
      sync(hammer.line.steps[hammer.ply - 1]);
      if (rule === 'retry') return;
      cg.set({ movable: { color: undefined } });
      later(650, () => {
        if (rule === 'restart') {
          played(expected);
          live.current.record(hammer.line, moves);
          hammer.restart();
          begin();
          return;
        }
        played(expected);
        missed = false;
        const step = hammer.skip();
        sound.reply(step.capture);
        sync(step);
        if (hammer.finished) finish(step);
        else later(REPLY_MS[live.current.settings.speed], reply);
        redraw();
      });
    }

    function finish(step: Step) {
      const before = mastery(cleanReps()).level;
      const levelled = !isSpotLine(hammer.line) && hammer.clean && mastery(cleanReps() + 1).level > before;
      live.current.record(hammer.line, moves, repMissed ? 'missed' : hammer.aided ? 'helped' : 'recalled');
      sound.finish(hammer.cleanReps, hammer.clean);
      if (levelled) sound.levelUp();
      buzz(live.current.settings.vibration, levelled ? [20, 40, 20, 40, 30] : [14, 30, 22]);
      if (live.current.settings.motion) {
        const { x, y } = centre(step.to);
        if (canvasEl.current && hammer.clean) burst(canvasEl.current, x, y, levelled ? 1 : Math.min(hammer.combo / 60, 0.8));
        countEl.current?.animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], {
          duration: 260,
          easing: 'cubic-bezier(.2,1.6,.4,1)',
        });
      }
      moves = [];
      setMessage(levelled ? `Level up: ${mastery(cleanReps() + 1).name}` : '');
      later(NEXT_REP_MS, () => {
        if (hammer.targetHit) {
          setPanel('done');
          return;
        }
        hammer.nextRep();
        begin();
      });
    }

    function centre(square: string) {
      const size = boardEl.current!.getBoundingClientRect().width / 8;
      const file = square.charCodeAt(0) - 97;
      const rank = Number(square[1]) - 1;
      return {
        x: ((hammer.side === 'white' ? file : 7 - file) + 0.5) * size,
        y: ((hammer.side === 'white' ? 7 - rank : rank) + 0.5) * size,
        size,
      };
    }

    function ring(square: string) {
      if (!live.current.settings.motion) return;
      const { x, y, size } = centre(square);
      const el = document.createElement('i');
      el.className = 'ring';
      el.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`;
      boardEl.current!.parentElement!.append(el);
      const peak = 1.5 + Math.min(hammer.combo / 50, 1) * 0.7;
      el.animate(
        [
          { transform: 'scale(.7)', opacity: 0.95 },
          { transform: `scale(${peak})`, opacity: 0 },
        ],
        { duration: 300, easing: 'ease-out' },
      ).onfinish = () => el.remove();
    }

    function stopPeeking() {
      peek = null;
      setPeeking(null);
    }

    game.current = {
      peek(by) {
        // Only while it's the user's move, so nothing is about to happen underneath.
        if (!hammer.usersTurn) return;
        const to = Math.min(Math.max((peek ?? hammer.ply) + by, 0), hammer.ply);
        if (to === hammer.ply) {
          stopPeeking();
          sync(hammer.line.steps[hammer.ply - 1]);
          return;
        }
        peek = to;
        setPeeking(to);
        const last = hammer.line.steps[to - 1];
        showPosition(cg, last?.fen ?? hammer.line.startFen, last, undefined, false, live.current.settings.motion);
        cg.setAutoShapes([]);
      },
      type: onUserMove,
      restart() {
        // While the target panel is up there is no rep to restart.
        if (hammer.targetHit && hammer.finished) return;
        clearTimeout(timer);
        if (moves.length) live.current.record(hammer.line, moves);
        if (hammer.finished) hammer.nextRep();
        else hammer.restart();
        setMessage('');
        setWhy('');
        begin();
      },
      hint() {
        if (!hammer.usersTurn || peek !== null) return;
        hinted++;
        hammer.usedHint();
        showShapes();
      },
      more() {
        hammer.target = 0;
        hammer.nextRep();
        setPanel(null);
        begin();
      },
    };
    begin();
    const resize = new ResizeObserver(() => cg.redrawAll());
    resize.observe(boardEl.current!);
    return () => {
      clearTimeout(timer);
      if (moves.length) live.current.record(hammer.line, moves);
      resize.disconnect();
      cg.destroy();
      boardEl.current?.replaceChildren();
    };
  }, [hammer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.target instanceof HTMLInputElement) return;
      if (panel) {
        if (e.key === 'Escape') panel === 'done' ? exit() : setPanel(null);
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'r') game.current?.restart();
      else if (key === 'h') game.current?.hint();
      else if (key === 'arrowleft') game.current?.peek(-1);
      else if (key === 'arrowright') game.current?.peek(1);
      else if (key === 'escape') exit();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [panel, exit]);

  const line = hammer.line;
  // Only what's been played: showing the rest of the line would give the answers away.
  const from = Math.max(0, hammer.ply - 6);
  const text = hammer.ply ? moveText({ ...line, steps: line.steps.slice(0, hammer.ply) }, from) : line.chapter;
  const heat = Math.min(hammer.combo / 40, 1);
  const accuracy = hammer.moves + hammer.misses ? Math.round((100 * hammer.moves) / (hammer.moves + hammer.misses)) : 100;

  return (
    <main className="train hammer-room" data-line={line.chapter} style={{ '--heat': heat } as React.CSSProperties}>
      <div className="frame" ref={frameEl}>
        <div className="board" ref={boardEl} />
        <canvas ref={canvasEl} aria-hidden="true" />
      </div>

      <div className="hud">
        <div className="count">
          <b id="reps" ref={countEl}>
            {recalling ? hammer.left : hammer.reps}
          </b>
          <span>{recalling ? (hammer.left === 1 ? 'line left' : 'lines left') : hammer.target ? `of ${hammer.target} reps` : hammer.reps === 1 ? 'rep' : 'reps'}</span>
        </div>
        <div className="combo">
          <b id="combo">{hammer.combo}</b>
          <span>combo</span>
        </div>
        <div className="now">
          <Level clean={progress[line.id]?.clean ?? 0} />
          <div className="line">
            <p role="status" className={why && 'why'}>
              {peeking !== null ? `Looking back at move ${Math.ceil(peeking / 2)}` : message ? `${message} ${why}` : text}
            </p>
            <button id="peek-back" aria-label="Previous move" disabled={!hammer.usersTurn || peeking === 0 || !hammer.ply} onClick={() => game.current?.peek(-1)}>
              ‹
            </button>
            <button id="peek-on" aria-label="Next move" disabled={peeking === null} onClick={() => game.current?.peek(1)}>
              ›
            </button>
          </div>
          <p className="sr" aria-live="polite">
            {heard}
          </p>
        </div>
      </div>

      {settings.typedMoves && <MoveBox fen={hammer.fen} ready={hammer.usersTurn && !panel && peeking === null} play={(from, to) => game.current?.type(from, to)} />}

      <nav>
        <button id="exit" onClick={exit}>
          Exit
        </button>
        <button id="options" onClick={() => setPanel('options')}>
          Options
        </button>
        <button id="hint" onClick={() => game.current?.hint()}>
          Hint
        </button>
        <button id="restart" onClick={() => game.current?.restart()}>
          Restart
        </button>
      </nav>

      {panel && (
        <div className="panel" role="dialog" aria-modal="true" aria-labelledby="panel-title">
          <div>
            {panel === 'options' ? (
              <>
                <h2 id="panel-title">Options</h2>
                <Feel settings={settings} change={change} />
                <p>
                  <a href={lichessBoard(hammer.fen, hammer.side)} target="_blank" rel="noreferrer">
                    Open this position on Lichess
                  </a>
                </p>
                <button id="close" className="go" autoFocus onClick={() => setPanel(null)}>
                  Back to it
                </button>
              </>
            ) : (
              <>
                <h2 id="panel-title">{recalling ? title : `${hammer.target} reps done`}</h2>
                <p>
                  {accuracy}% accurate, {hammer.cleanReps} clean, longest combo {hammer.bestCombo}.
                  {recalling && ' By the end you had every one without help. Each comes back when it starts to fade.'}
                </p>
                {!recalling && (
                  <button id="more" className="go" autoFocus onClick={() => game.current?.more()}>
                    Keep hammering
                  </button>
                )}
                <button id="finish" className={recalling ? 'go' : 'plain'} autoFocus={recalling} onClick={exit}>
                  Finish
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
