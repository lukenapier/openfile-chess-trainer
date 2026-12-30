import type { Color } from 'chessops/types';
import { branchPly, fenBefore, positionKey, type Line, type Step } from './lines';

export type OnMistake = 'retry' | 'restart' | 'continue';

export interface HammerOptions {
  /** 0 means repeat forever. */
  target: number;
  fromBranch: boolean;
}

export type PlayResult =
  | { kind: 'correct'; step: Step; finished: boolean }
  /** In the study, but not where this rep is going. Not a mistake. */
  | { kind: 'also-good' }
  | { kind: 'wrong'; expected: Step };

/**
 * One hammering session: which line is up, how far in we are, and the counts.
 * No timers, sound or DOM in here, so the rules can be tested on their own.
 */
export class Hammer {
  line: Line;
  ply = 0;
  reps = 0;
  cleanReps = 0;
  combo = 0;
  bestCombo = 0;
  moves = 0;
  misses = 0;
  /** Correct moves in a row within this rep; drives the rising pitch. */
  run = 0;
  clean = true;
  target: number;
  readonly lineReps = new Map<string, number>();

  private turn = 0;
  private readonly known = new Map<string, Set<string>>();

  constructor(
    readonly lines: Line[],
    private readonly course: Line[],
    readonly side: Color,
    readonly options: HammerOptions,
  ) {
    if (!lines.length) throw new Error('Hammer needs at least one line');
    this.target = options.target;
    this.line = lines[0];
    for (const line of course)
      line.steps.forEach((step, i) => {
        const key = positionKey(fenBefore(line, i));
        const moves = this.known.get(key);
        if (moves) moves.add(step.uci);
        else this.known.set(key, new Set([step.uci]));
      });
    this.restart();
  }

  get next(): Step | undefined {
    return this.line.steps[this.ply];
  }
  get fen(): string {
    return fenBefore(this.line, this.ply);
  }
  get usersTurn(): boolean {
    return this.next?.color === this.side;
  }
  get finished(): boolean {
    return this.ply >= this.line.steps.length;
  }
  get targetHit(): boolean {
    return this.target > 0 && this.reps >= this.target;
  }

  /** Back to the start of the current line without counting a rep. */
  restart(): void {
    this.ply = this.startPly(this.line);
    this.run = 0;
    this.clean = true;
  }

  nextRep(): void {
    this.turn = (this.turn + 1) % this.lines.length;
    this.line = this.lines[this.turn];
    this.restart();
  }

  /** Plays the opponent's move. */
  reply(): Step | undefined {
    if (this.finished || this.usersTurn) return undefined;
    return this.line.steps[this.ply++];
  }

  play(uci: string): PlayResult {
    const expected = this.next;
    if (!expected || !this.usersTurn) throw new Error("Not the user's turn");

    if (uci !== expected.uci) {
      const other = this.lines.find(line => this.continues(line, uci));
      if (other) this.line = other;
      else if (this.known.get(positionKey(this.fen))?.has(uci)) return { kind: 'also-good' };
      else {
        this.misses++;
        this.combo = 0;
        this.run = 0;
        this.clean = false;
        return { kind: 'wrong', expected };
      }
    }
    const step = this.line.steps[this.ply++];
    this.moves++;
    this.run++;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (this.finished) this.completeRep();
    return { kind: 'correct', step, finished: this.finished };
  }

  /** After a mistake in "keep going" mode: the app plays the right move. */
  skip(): Step {
    const step = this.line.steps[this.ply++];
    if (this.finished) this.completeRep();
    return step;
  }

  /** Asking for help keeps the combo but the rep no longer counts as clean. */
  usedHint(): void {
    this.clean = false;
  }

  private completeRep(): void {
    this.reps++;
    if (this.clean) this.cleanReps++;
    this.lineReps.set(this.line.id, (this.lineReps.get(this.line.id) ?? 0) + 1);
  }

  /** Never starts so late that there is no move left to play. */
  private startPly(line: Line): number {
    return this.options.fromBranch ? Math.min(branchPly(line, this.course), line.steps.length - 1) : 0;
  }

  private continues(line: Line, uci: string): boolean {
    if (line.steps[this.ply]?.uci !== uci) return false;
    if (positionKey(line.startFen) !== positionKey(this.line.startFen)) return false;
    for (let i = 0; i < this.ply; i++) if (line.steps[i].uci !== this.line.steps[i].uci) return false;
    return true;
  }
}
