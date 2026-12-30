import { describe, expect, it } from 'vitest';
import { Hammer, type HammerOptions } from '../src/core/hammer';
import { spoken, studyId } from '../src/core/notes';
import { branchPly, linesFromPgn, moveText } from '../src/core/lines';
import { pickedKeys } from '../src/core/picks';
import { autoHint, mastery } from '../src/core/mastery';

const PONZIANI = `[Event "Ponziani: Main"]

1. e4 e5 2. Nf3 Nc6 3. c3 Nf6 (3... d5 4. Qa4 f6) 4. d4 Nxe4 (4... exd4 5. e5 Nd5 6. cxd4) 5. d5 *`;
const options: HammerOptions = { target: 0, fromBranch: false };
const sans = (pgn: string, side: 'white' | 'black' = 'white') =>
  linesFromPgn(pgn, side).lines.map(l => l.steps.map(s => s.san).join(' '));

describe('linesFromPgn', () => {
  it('splits variations and trims trailing opponent moves', () => {
    expect(sans(PONZIANI)).toEqual([
      'e4 e5 Nf3 Nc6 c3 Nf6 d4 Nxe4 d5',
      'e4 e5 Nf3 Nc6 c3 Nf6 d4 exd4 e5 Nd5 cxd4',
      'e4 e5 Nf3 Nc6 c3 d5 Qa4',
    ]);
  });
  it('trims for black too', () => {
    expect(sans('1. e4 e5 2. Nf3 Nc6 3. c3 *', 'black')).toEqual(['e4 e5 Nf3 Nc6']);
  });
  it('drops duplicates and lines contained in longer ones', () => {
    expect(sans('[Event "A"]\n\n1. e4 e5 2. Nf3 *\n\n[Event "B"]\n\n1. e4 e5 2. Nf3 Nc6 3. c3 *\n\n[Event "C"]\n\n1. e4 e5 2. Nf3 Nc6 3. c3 *')).toEqual([
      'e4 e5 Nf3 Nc6 c3',
    ]);
  });
  it('reports empty chapters and bad moves instead of throwing', () => {
    const r = linesFromPgn('[Event "Intro"]\n\n*\n\n[Event "Oops"]\n\n1. e4 e5 2. Ke4 *', 'white');
    expect(r.lines).toHaveLength(1);
    expect(r.problems).toHaveLength(2);
  });
  it('finds nothing in plain text', () => {
    expect(linesFromPgn('hello there', 'white').lines).toEqual([]);
    expect(linesFromPgn('', 'white').lines).toEqual([]);
  });
  it('supports custom start positions and move numbers', () => {
    const { lines } = linesFromPgn('[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 7"]\n[SetUp "1"]\n\n7... Kd7 8. e4 *', 'white');
    expect(moveText(lines[0])).toBe('7… Kd7 8. e4');
  });
  it('shows castling where the king lands, and flags en passant as a capture', () => {
    const [line] = linesFromPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *', 'white').lines;
    expect(line.steps.at(-1)).toMatchObject({ san: 'O-O', to: 'g1', uci: 'e1h1', capture: false });
    const [ep] = linesFromPgn('1. e4 a6 2. e5 d5 3. exd6 *', 'white').lines;
    expect(ep.steps.at(-1)?.capture).toBe(true);
  });
});

describe('notes and chapters', () => {
  const pgn = `[Event "S: One"]
[StudyName "S"]
[ChapterName "One"]
[Annotator "https://lichess.org/@/someone"]
[ChapterURL "https://lichess.org/study/abcdEFGH/12345678"]

{ Welcome } 1. e4 { Good. } { [%csl Re4][%cal Gd2d4] } e5 (1... c5 { Sicilian } ) (1... e6 { French }) 2. Nf3 { [%eval 0.2] } *

[Event "S: Divider"]
[StudyName "S"]
[ChapterName "Divider"]

1. e4 *

[Event "S: Game"]
[StudyName "S"]
[ChapterName "Game"]
[White "Someone"]
[Result "1-0"]

1. e4 e5 2. Bc4 1-0`;
  const study = linesFromPgn(pgn, 'white');
  it('reads notes, shapes, author and link', () => {
    expect(study).toMatchObject({ title: 'S', author: 'someone', url: 'https://lichess.org/study/abcdEFGH' });
    expect(study.chapters[0].intro.note).toBe('Welcome');
    const [first, second] = study.chapters[0].learn[0].steps;
    expect(first).toMatchObject({
      note: 'Good.',
      shapes: [{ color: 'red', from: 'e4', to: 'e4' }, { color: 'green', from: 'd2', to: 'd4' }],
    });
    expect(second.note).toBe('');
    expect(study.chapters[0].learn[0].steps[2].note).toBe('');
  });
  it('keeps closing opponent moves for Learn but not for drilling', () => {
    expect(study.chapters[0].learn.map(l => l.tail.map(s => s.note))).toEqual([[], ['Sicilian'], ['French']]);
    expect(study.chapters[0].drill).toHaveLength(1);
  });
  it('marks games and drops bare divider chapters', () => {
    expect(study.chapters.map(c => [c.name, c.game])).toEqual([['One', false], ['Game', true]]);
  });
  it('reads notes as speech and finds study links', () => {
    expect(spoken('→ Play Nf3, then Bxc6+ and O-O. See https://lichess.org/abc')).toBe(
      'Play knight f3, then bishop takes c6 check and castles. See',
    );
    expect(studyId(' https://lichess.org/study/LLGCk9Bp/p4clScVW ')).toBe('LLGCk9Bp');
    expect(studyId('1. e4 e5')).toBeUndefined();
  });
});

describe('Hammer', () => {
  const { lines } = linesFromPgn(PONZIANI, 'white');
  const playRep = (h: Hammer) => {
    while (!h.finished) if (!h.reply()) h.play(h.next!.uci);
  };

  it('cycles lines and counts clean reps past any target', () => {
    const h = new Hammer(lines, lines, 'white', { ...options, target: 3 });
    for (let i = 0; i < 7; i++) {
      expect(h.line.id).toBe(lines[i % 3].id);
      playRep(h);
      expect(h.targetHit).toBe(i >= 2);
      h.nextRep();
    }
    expect(h).toMatchObject({ reps: 7, cleanReps: 7, misses: 0, combo: h.moves });
  });
  it('a miss breaks the combo, stays on the move and spoils the clean rep', () => {
    const h = new Hammer([lines[0]], lines, 'white', options);
    h.play('e2e4');
    h.reply();
    expect(h.play('a2a3')).toMatchObject({ kind: 'wrong', expected: { san: 'Nf3' } });
    expect(h).toMatchObject({ combo: 0, ply: 2, clean: false });
    playRep(h);
    expect(h).toMatchObject({ reps: 1, cleanReps: 0 });
  });
  it('accepts other study moves', () => {
    const two = linesFromPgn('1. e4 (1. d4 d5 2. c4) 1... e5 2. Nf3 *', 'white').lines;
    const both = new Hammer(two, two, 'white', options);
    expect(both.play('d2d4').kind).toBe('correct');
    expect(both.line.id).toBe(two[1].id);
    const one = new Hammer([two[0]], two, 'white', options);
    expect(one.play('d2d4').kind).toBe('also-good');
    expect(one).toMatchObject({ misses: 0, clean: true, ply: 0 });
  });
  it('can start where lines branch', () => {
    expect(branchPly(lines[0], lines)).toBe(5);
    const h = new Hammer([lines[0]], lines, 'white', { ...options, fromBranch: true });
    expect(h.ply).toBe(5);
    expect(h.reply()?.san).toBe('Nf6');
  });
  it('keep going finishes the rep even when the last move was missed', () => {
    const h = new Hammer([lines[2]], lines, 'white', options);
    while (h.ply < h.line.steps.length - 1) if (!h.reply()) h.play(h.next!.uci);
    h.play('a2a3');
    h.skip();
    expect(h).toMatchObject({ reps: 1, cleanReps: 0, finished: true });
  });
});

it('hammer picks: untouched means the first chapter, then exactly what is ticked', () => {
  const study = linesFromPgn(PONZIANI, 'white');
  const keys = study.lines.map(l => l.key);
  expect(pickedKeys(study, null)).toEqual(new Set(keys));
  expect(pickedKeys(study, [keys[0], 'gone'])).toEqual(new Set([keys[0]]));
  expect(pickedKeys(study, []).size).toBe(0);
  // Ticking the third of three lines must leave all three ticked.
  expect(pickedKeys(study, keys).size).toBe(3);
});

it('mastery climbs and hints fade', () => {
  expect(mastery(0)).toMatchObject({ level: 0, progress: 0 });
  expect(mastery(10)).toMatchObject({ name: 'Steady', progress: 0 });
  expect(mastery(500)).toMatchObject({ name: 'Automatic', progress: 1 });
  expect([0, 1, 3].map(autoHint)).toEqual(['move', 'piece', 'none']);
});
