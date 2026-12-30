import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { Chess, normalizeMove } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { parseFen } from 'chessops/fen';
import type { Color, NormalMove } from 'chessops/types';
import { makeUci, parseSquare } from 'chessops/util';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Hammer } from '../core/hammer';
import { branchPly, moveText, type Line, type Step } from '../core/lines';
import { autoHint, mastery, type Progress } from '../core/mastery';
import type { ReplySpeed, Settings } from '../core/store';
import type { ChangeSettings } from './App';
import { burst } from './burst';
import { Feel, Level } from './controls';
import { buzz, sound } from './sound';

const REPLY_MS: Record<ReplySpeed, number> = { instant: 0, quick: 170, steady: 480 };
/** The final position stays up this long. The spec allows half a second at most. */
const NEXT_REP_MS = 340;
const brush = (key: string, color: string) => ({ key, color, opacity: 1, lineWidth: 11 });

interface Props {
  lines: Line[];
  course: Line[];
  side: Color;
  settings: Settings;
  change: ChangeSettings;
  progress: Record<string, Progress>;
  record: (id: string, clean: boolean) => void;
  exit: () => void;
}

const positionAt = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

export function Trainer(props: Props) {
  const { lines, course, side, settings, change, progress, exit } = props;
  const [hammer] = useState(
    () =>
      new Hammer(lines, course, side, {
        target: settings.target,
        fromBranch: settings.fromBranch,
      }),
  );
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [panel, setPanel] = useState<'done' | 'options' | null>(null);
  const [message, setMessage] = useState('');
  const boardEl = useRef<HTMLDivElement>(null);
  const frameEl = useRef<HTMLDivElement>(null);
  const canvasEl = useRef<HTMLCanvasElement>(null);
  const countEl = useRef<HTMLElement>(null);
  // Timers and board callbacks outlive a render, so they read the latest props here.
  const live = useRef(props);
  live.current = props;
  const game = useRef<{ restart: () => void; hint: () => void; more: () => void }>(null);

  useEffect(() => {
    const cg: Api = Chessground(boardEl.current!, {
      orientation: side,
      coordinates: false,
      highlight: { lastMove: true, check: true },
      animation: { enabled: true, duration: 140 },
      movable: { free: false, color: undefined, showDests: false, events: { after: onUserMove } },
      premovable: { enabled: true, showDests: false },
      draggable: { showGhost: true },
      drawable: {
        enabled: false,
        brushes: {
          green: brush('g', '#1f7a55'),
          red: brush('r', '#ff6b4a'),
          blue: brush('b', '#2f6db3'),
          yellow: brush('y', '#e0a100'),
        },
      },
    });
    let timer = 0;
    let missed = false;
    let hinted = 0;
    const later = (ms: number, run: () => void) => {
      clearTimeout(timer);
      if (ms) timer = window.setTimeout(run, ms);
      else run();
    };
    const cleanReps = () => live.current.progress[hammer.line.id]?.clean ?? 0;

    const arrow = (step: Step, whole: boolean): DrawShape[] =>
      whole
        ? [{ orig: step.from as Key, dest: step.to as Key, brush: 'red' }]
        : [{ orig: step.from as Key, brush: 'red' }];

    function showShapes() {
      const step = hammer.usersTurn ? hammer.next : undefined;
      if (!step) return cg.setAutoShapes([]);
      const auto = live.current.settings.fadingHints ? autoHint(cleanReps()) : 'none';
      if (missed || hinted > 1 || auto === 'move') cg.setAutoShapes(arrow(step, true));
      else if (hinted || auto === 'piece') cg.setAutoShapes(arrow(step, false));
      else cg.setAutoShapes([]);
    }

    /** Makes the board match the session, whoever's turn it is. */
    function sync(last?: Step) {
      const pos = positionAt(hammer.fen);
      const active = !hammer.finished;
      cg.set({
        fen: hammer.fen,
        turnColor: pos.turn,
        check: pos.isCheck(),
        lastMove: last ? [last.from as Key, last.to as Key] : undefined,
        animation: { enabled: live.current.settings.motion },
        movable: {
          color: active ? side : undefined,
          dests: active && hammer.usersTurn ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map(),
        },
      });
      showShapes();
    }

    function begin() {
      missed = false;
      hinted = 0;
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
      sync(step);
      if (cg.state.premovable.current) cg.playPremove();
    }

    function onUserMove(from: Key, to: Key) {
      const expected = hammer.next;
      if (!expected || !hammer.usersTurn) return sync();
      const move: NormalMove = { from: parseSquare(from as never), to: parseSquare(to as never) };
      const pos = positionAt(hammer.fen);
      let uci = makeUci(normalizeMove(pos, move));
      if (pos.board.pawn.has(move.from) && (move.to < 8 || move.to >= 56))
        // No promotion dialog: take the study's piece if the pawn move matches, else a queen.
        uci = expected.uci.startsWith(uci) ? expected.uci : `${uci}q`;

      const result = hammer.play(uci);
      if (result.kind === 'correct') {
        missed = false;
        hinted = 0;
        setMessage('');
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
      sound.miss();
      buzz(live.current.settings.vibration, [12, 40, 12]);
      setMessage(`The move is ${expected.san}`);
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
          hammer.restart();
          begin();
          return;
        }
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
      const levelled = hammer.clean && mastery(cleanReps() + 1).level > before;
      live.current.record(hammer.line.id, hammer.clean);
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
        x: ((side === 'white' ? file : 7 - file) + 0.5) * size,
        y: ((side === 'white' ? 7 - rank : rank) + 0.5) * size,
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

    game.current = {
      restart() {
        // While the target panel is up there is no rep to restart.
        if (hammer.targetHit && hammer.finished) return;
        clearTimeout(timer);
        if (hammer.finished) hammer.nextRep();
        else hammer.restart();
        setMessage('');
        begin();
      },
      hint() {
        if (!hammer.usersTurn) return;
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
      resize.disconnect();
      cg.destroy();
      boardEl.current?.replaceChildren();
    };
  }, [hammer, side]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (panel) {
        if (e.key === 'Escape') panel === 'done' ? exit() : setPanel(null);
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'r') game.current?.restart();
      else if (key === 'h') game.current?.hint();
      else if (key === 'escape') exit();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [panel, exit]);

  const line = hammer.line;
  const heat = Math.min(hammer.combo / 40, 1);
  const accuracy = hammer.moves + hammer.misses ? Math.round((100 * hammer.moves) / (hammer.moves + hammer.misses)) : 100;

  return (
    <main className="train" style={{ '--heat': heat } as React.CSSProperties}>
      <div className="frame" ref={frameEl}>
        <div className="board" ref={boardEl} />
        <canvas ref={canvasEl} aria-hidden="true" />
      </div>

      <div className="hud">
        <div className="count">
          <b id="reps" ref={countEl}>
            {hammer.reps}
          </b>
          <span>{hammer.target ? `of ${hammer.target} reps` : hammer.reps === 1 ? 'rep' : 'reps'}</span>
        </div>
        <div className="combo">
          <b id="combo">{hammer.combo}</b>
          <span>combo</span>
        </div>
        <div className="now">
          <Level clean={progress[line.id]?.clean ?? 0} />
          <p role="status">{message || moveText(line, branchPly(line, course))}</p>
        </div>
      </div>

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
                <button id="close" className="go" autoFocus onClick={() => setPanel(null)}>
                  Back to it
                </button>
              </>
            ) : (
              <>
                <h2 id="panel-title">{hammer.target} reps done</h2>
                <p>
                  {accuracy}% accurate, {hammer.cleanReps} clean, longest combo {hammer.bestCombo}.
                </p>
                <button id="more" className="go" autoFocus onClick={() => game.current?.more()}>
                  Keep hammering
                </button>
                <button id="finish" className="plain" onClick={exit}>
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
