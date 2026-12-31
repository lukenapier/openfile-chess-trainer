import { describe, expect, it } from 'vitest';
import { Hammer, type HammerOptions } from '../src/core/hammer';
import { findStudyId, studyId } from '../src/core/notes';
import { describeUpdate, makeStudy, parseSaved, upgradeKeys } from '../src/core/library';
import { branchPly, cardsOf, linesFromPgn, moveText, positionKey } from '../src/core/lines';
import { fromLines, isDue, lineMemory, recall, remember, strength, unscheduled } from '../src/core/memory';
import { readBackup, writeBackup } from '../src/core/backup';
import { interleave, joinPlans, planLines } from '../src/core/plan';
import * as rep from '../src/core/repertoire';
import { missedSpot, solvedSpot, spotLines, upgradeSpots } from '../src/core/spots';
import { pickedKeys } from '../src/core/picks';
import { autoHint, mastery } from '../src/core/mastery';

const PONZIANI = `[Event "Ponziani: Main"]

1. e4 e5 2. Nf3 Nc6 3. c3 Nf6 (3... d5 4. Qa4 f6) 4. d4 Nxe4 (4... exd4 5. e5 Nd5 6. cxd4) 5. d5 *`;
const options: HammerOptions = { target: 0, fromBranch: false, order: 'turn' };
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
  it('finds study links', () => {
    expect(studyId(' https://lichess.org/study/LLGCk9Bp/p4clScVW ')).toBe('LLGCk9Bp');
    expect(studyId('1. e4 e5')).toBeUndefined();
    expect(findStudyId('Look at this! https://lichess.org/study/LLGCk9Bp/p4clScVW')).toBe('LLGCk9Bp');
    expect(findStudyId('https://lichess.org/study/search?q=x')).toBeUndefined();
  });
});

describe('Hammer', () => {
  const { lines } = linesFromPgn(PONZIANI, 'white');
  const playRep = (h: Hammer) => {
    while (!h.finished) if (!h.reply()) h.play(h.next!.uci);
  };

  it('cycles lines and counts clean reps past any target', () => {
    const h = new Hammer(lines, lines, { ...options, target: 3 });
    for (let i = 0; i < 7; i++) {
      expect(h.line.id).toBe(lines[i % 3].id);
      playRep(h);
      expect(h.targetHit).toBe(i >= 2);
      h.nextRep();
    }
    expect(h).toMatchObject({ reps: 7, cleanReps: 7, misses: 0, combo: h.moves });
  });
  it('a miss breaks the combo, stays on the move and spoils the clean rep', () => {
    const h = new Hammer([lines[0]], lines, options);
    h.play('e2e4');
    h.reply();
    expect(h.play('a2a3')).toMatchObject({ kind: 'wrong', expected: { san: 'Nf3' } });
    expect(h).toMatchObject({ combo: 0, ply: 2, clean: false });
    playRep(h);
    expect(h).toMatchObject({ reps: 1, cleanReps: 0 });
  });
  it('accepts other study moves', () => {
    const two = linesFromPgn('1. e4 (1. d4 d5 2. c4) 1... e5 2. Nf3 *', 'white').lines;
    const both = new Hammer(two, two, options);
    expect(both.play('d2d4').kind).toBe('correct');
    expect(both.line.id).toBe(two[1].id);
    const one = new Hammer([two[0]], two, options);
    expect(one.play('d2d4').kind).toBe('also-good');
    expect(one).toMatchObject({ misses: 0, clean: true, ply: 0 });
  });
  it('can start where lines branch', () => {
    expect(branchPly(lines[0], lines)).toBe(5);
    const h = new Hammer([lines[0]], lines, { ...options, fromBranch: true });
    expect(h.ply).toBe(5);
    expect(h.reply()?.san).toBe('Nf6');
  });
  it('keep going finishes the rep even when the last move was missed', () => {
    const h = new Hammer([lines[2]], lines, options);
    while (h.ply < h.line.steps.length - 1) if (!h.reply()) h.play(h.next!.uci);
    h.play('a2a3');
    h.skip();
    expect(h).toMatchObject({ reps: 1, cleanReps: 0, finished: true });
  });
});

describe('recall sessions', () => {
  const { lines } = linesFromPgn(PONZIANI, 'white');
  const rep = (h: Hammer, help = false) => {
    if (help) h.usedHint();
    while (!h.finished) if (!h.reply()) h.play(h.next!.uci);
  };
  it('brings back lines that needed help and ends once all are remembered', () => {
    const h = new Hammer(lines, lines, { ...options, order: 'recall' });
    const played: string[] = [];
    for (let i = 0; !h.targetHit && i < 20; i++) {
      if (i) h.nextRep();
      played.push(h.line.id);
      rep(h, i === 0);
    }
    expect(played).toEqual([lines[0].id, lines[1].id, lines[2].id, lines[0].id]);
  });
  it('shuffle plays every line once per round without repeats back to back', () => {
    const h = new Hammer(lines, lines, { ...options, order: 'shuffle' });
    const played: string[] = [];
    for (let i = 0; i < 30; i++) {
      if (i) h.nextRep();
      played.push(h.line.id);
      rep(h);
    }
    for (let i = 0; i < 30; i += 3) expect(new Set(played.slice(i, i + 3)).size).toBe(3);
    expect(played.some((id, i) => id === played[i - 1])).toBe(false);
  });
  it('trouble spots ask for just the missed move', () => {
    const key = lines[2].steps[6].card;
    expect(upgradeSpots({ [`${lines[2].id}:6`]: 2 }, lines.map(l => ({ id: l.id, cards: cardsOf(l) })))).toEqual({ [key]: 2 });
    let spots = missedSpot(missedSpot({}, key), key);
    const [spot] = spotLines(lines, spots);
    expect(spot.steps.map(s => s.san)).toEqual(['d5', 'Qa4']);
    const h = new Hammer([spot], lines, { ...options, order: 'recall' });
    expect(h.reply()?.san).toBe('d5');
    expect(h.play('d1a4')).toMatchObject({ kind: 'correct', finished: true });
    spots = solvedSpot(solvedSpot(spots, key), key);
    expect(spots).toEqual({});
  });
});

describe('memory', () => {
  const day = 864e5;
  const now = new Date(2026, 5, 1, 12).getTime();
  it('spaces reps out while they are remembered, and pulls them in after a miss', () => {
    let m = remember(undefined, 'recalled', now);
    const gaps = [];
    for (let i = 0; i < 5; i++) {
      gaps.push((m.due - m.last) / day);
      m = remember(m, 'recalled', m.due);
    }
    expect(gaps[0]).toBeLessThanOrEqual(3);
    expect(gaps[4]).toBeGreaterThan(gaps[0] * 4);
    const slipped = remember(m, 'missed', m.due);
    expect(slipped.due - slipped.last).toBeLessThan(m.due - m.last);
  });
  it('counts an evening and the next morning as a day apart', () => {
    const evening = new Date(2026, 5, 1, 22).getTime();
    const morning = new Date(2026, 5, 2, 7).getTime();
    const m = remember(undefined, 'missed', evening);
    expect(isDue(m, evening)).toBe(false);
    expect(isDue(m, morning)).toBe(true);
    const next = remember(m, 'recalled', morning);
    expect(next.stability).toBeGreaterThan(m.stability);
    expect(recall(m, morning)).toBeLessThan(0.99);
  });
  it('ignores cramming, and fades with time', () => {
    const m = remember(undefined, 'recalled', now);
    expect(remember(m, 'recalled', now + 1000)).toBe(m);
    expect(recall(m, now)).toBeCloseTo(1);
    expect(recall(m, now + 30 * day)).toBeLessThan(recall(m, now + 3 * day));
    expect(strength(m, now)).toBe('Strong');
    expect(strength(m, now + 200 * day)).toBe('Slipping');
    expect(isDue(unscheduled(now), now)).toBe(true);
  });
  it('remembers moves, so lines share what they have in common', () => {
    const [a, b] = linesFromPgn(PONZIANI, 'white').lines;
    const learned = remember(undefined, 'recalled', now);
    const memory = fromLines([{ id: a.id, cards: cardsOf(a) }], { [a.id]: learned }, {});
    expect(lineMemory(cardsOf(a), memory)).toEqual(learned);
    expect(lineMemory(cardsOf(b), memory)).toBeUndefined();
    expect(memory[b.steps[0].card]).toEqual(learned);
  });
  it('plans only the stretch that is fading, weakest first, and covers shared moves once', () => {
    const { lines } = linesFromPgn(PONZIANI, 'white');
    const fresh = remember(undefined, 'recalled', now);
    const memory = Object.fromEntries(lines.flatMap(cardsOf).map(c => [c, fresh]));
    const old = (days: number) => remember(undefined, 'recalled', now - days * day);
    const c3 = lines[0].steps[4].card;
    const end = lines[1].steps.at(-1)!.card;
    const plan = planLines(lines, { ...memory, [c3]: old(40), [end]: old(9) }, 3, now);
    expect(plan.fresh).toEqual([]);
    expect(plan.fading).toHaveLength(1);
    expect(plan.fading[0].line.steps.at(-1)!.card).toBe(end);
    expect(plan.fading[0].line.from).toBe(0);
    const only = planLines(lines, { ...memory, [end]: old(9) }, 3, now).fading[0];
    expect(only.line.from).toBe(lines[1].steps.length - 1 - 4);
    expect(only.prompt).not.toContain(lines[1].steps.at(-1)!.san);
  });
  it('starts a few new lines, a stretch at a time', () => {
    const { lines } = linesFromPgn(PONZIANI, 'white');
    const plan = planLines(lines, {}, 2, now);
    expect(plan.fresh).toHaveLength(2);
    expect(plan.fresh.every(t => cardsOf(t.line).length <= 6)).toBe(true);
    expect(joinPlans([plan, plan], 3).fresh).toHaveLength(3);
    expect(planLines(lines, {}, 0, now)).toEqual({ fading: [], fresh: [] });
  });
  it('interleaves new lines among known ones', () => {
    expect(interleave([1, 2, 3, 4], [9, 8])).toEqual([1, 2, 9, 3, 8, 4]);
    expect(interleave([], [9])).toEqual([9]);
  });
});

describe('library', () => {
  const chapter = (id: string, moves: string) =>
    `[Event "S: ${id}"]\n[StudyName "S"]\n[ChapterName "${id}"]\n[ChapterURL "https://lichess.org/study/abcdEFGH/${id}"]\n[Orientation "black"]\n\n${moves} *\n\n`;
  const one = chapter('chapter1', '1. e4 e5 2. Nf3 Nc6');
  const two = chapter('chapter2', '1. d4 d5 2. c4 e6');

  it('gives a study one entry per side and remembers its orientation', () => {
    expect(makeStudy(one, 'black', []).id).toBe('abcdEFGH-black');
    expect(makeStudy(one, 'white', []).id).toBe('abcdEFGH-white');
    expect(linesFromPgn(one, 'white').orientation).toBe('black');
  });
  it('leaves out skipped chapters', () => {
    const saved = makeStudy(one + two, 'black', ['chapter1']);
    expect(saved.learnKeys).toHaveLength(1);
    expect(parseSaved(saved).chapters.map(c => c.name)).toEqual(['chapter2']);
  });
  it('refreshing keeps picks, and keys survive reordered chapters', () => {
    const before = { ...makeStudy(one, 'black', []), room: 'hammer' as const };
    before.picked = [...before.learnKeys];
    const after = makeStudy(two + one, 'black', [], before);
    expect(after).toMatchObject({ room: 'hammer', picked: before.picked });
    expect(after.learnKeys).toContain(before.learnKeys[0]);
    expect(pickedKeys(parseSaved(after), after.picked).size).toBe(1);
    expect(describeUpdate(before, after)).toBe('Updated. 1 line added.');
    expect(describeUpdate(after, before)).toBe('Updated. 1 line removed.');
    expect(describeUpdate(before, before)).toBe('Already up to date.');
  });
  it('upgrades keys from the first playtest builds', () => {
    const study = linesFromPgn(one + two, 'black');
    const key = study.chapters[1].learn[0].key;
    expect(upgradeKeys(study, [`1-${key.split('-')[1]}`, 'other'])).toEqual([key, 'other']);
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

describe('repertoire', () => {
  const white = (pgn: string) => linesFromPgn(pgn, 'white').lines;
  const build = (...pgns: string[]) => pgns.reduce((r, p) => rep.addLines(r, white(p), 'S').rep, rep.emptyRepertoire('white'));
  const text = (r: rep.Repertoire) => rep.asStudy(r).lines.map(l => l.steps.map(s => s.san).join(' '));
  const keyAfter = (pgn: string) => positionKey(white(pgn)[0].steps.at(-1)!.fen);

  it('gives lines the same id as in a study, so progress is shared', () => {
    const [line] = white('1. e4 e5 2. Nf3 *');
    expect(rep.asStudy(build('1. e4 e5 2. Nf3 *')).lines[0].id).toBe(line.id);
  });
  it('merges transpositions without doubling what follows', () => {
    const r = build('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 *', '1. d4 Nf6 2. c4 e6 3. Nc3 d5 4. Bg5 *');
    expect(text(r)).toEqual(['d4 d5 c4 e6 Nc3 Nf6 Bg5', 'd4 Nf6 c4 e6 Nc3 d5 Bg5']);
  });
  it('survives moves that lead back to where they started', () => {
    expect(text(build('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 *'))).toEqual(['Nf3 Nf6 Ng1 Ng8 Nf3']);
  });
  it('counts what is new, and keeps my move in a clash unless told otherwise', () => {
    const mine = build('1. e4 e5 2. Nf3 Nc6 3. c3 *');
    const theirs = white('1. e4 e5 2. Nf3 (2. Nc3 Nf6 3. f4) 2... Nc6 3. c3 *\n\n1. e4 c5 2. Nf3 *');
    const merge = rep.addLines(mine, theirs, 'T');
    expect(merge).toMatchObject({ added: 1, already: 1, loose: 0 });
    expect(merge.clashes.map(c => c.options.map(o => o.san))).toEqual([['Nf3', 'Nc3']]);
    expect(text(merge.rep)).toEqual(['e4 e5 Nf3 Nc6 c3', 'e4 c5 Nf3']);
    expect(rep.alternates(merge.rep).map(l => l.steps[0].san)).toEqual(['Nc3']);
    const taken = rep.addLines(mine, theirs, 'T', new Set([merge.clashes[0].key]));
    expect(text(taken.rep)).toEqual(['e4 e5 Nc3 Nf6 f4', 'e4 c5 Nf3']);
    expect(rep.addLines(merge.rep, theirs, 'T')).toMatchObject({ added: 0, clashes: [] });
    expect(text(mine)).toEqual(['e4 e5 Nf3 Nc6 c3']);
  });
  it('uses the first move when one study gives several', () => {
    const merge = rep.addLines(rep.emptyRepertoire('white'), white('1. e4 e5 2. Nf3 (2. Bc4) (2. f4) *'), 'S');
    expect(merge).toMatchObject({ choices: 1, clashes: [] });
    expect(text(merge.rep)).toEqual(['e4 e5 Nf3']);
    expect(rep.decisions(merge.rep)[0].options.map(o => o.san)).toEqual(['Nf3', 'Bc4', 'f4']);
  });
  it('refuses lines it cannot reach', () => {
    const odd = white('[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *');
    expect(rep.addLines(build('1. e4 *'), odd, 'S')).toMatchObject({ loose: 1, added: 0 });
  });
  it('can be edited by hand', () => {
    const line = white('1. e4 e5 2. f4 *')[0];
    const r = build('1. e4 e5 2. Nf3 Nc6 3. c3 *');
    const kept = rep.addPath(r, line.steps, false);
    expect(text(kept)).toEqual(['e4 e5 Nf3 Nc6 c3']);
    const switched = rep.addPath(r, line.steps, true);
    expect(text(switched)).toEqual(['e4 e5 f4']);
    const key = rep.decisions(switched)[0].key;
    expect(text(rep.makeMain(switched, key, 'g1f3'))).toEqual(['e4 e5 Nf3 Nc6 c3']);
    const removed = rep.removeMove(switched, key, 'f2f4');
    expect(text(removed)).toEqual(['e4 e5 Nf3 Nc6 c3']);
    const after = keyAfter('1. e4 *');
    expect(text(rep.leaveOut(r, after, 'e7e5', true))).toEqual(['e4']);
    const gone = rep.removeMove(r, after, 'e7e5');
    expect(text(gone)).toEqual(['e4']);
    expect(Object.keys(gone.nodes)).toHaveLength(1);
    expect(rep.isEmpty(rep.removeMove(gone, rep.START, 'e2e4'))).toBe(true);
    expect(rep.asStudy(rep.writeNote(r, after, 'e7e5', 'Solid.')).lines[0].steps[1].note).toBe('Solid.');
  });
  it('saves as a PGN that reads back the same', () => {
    const r = build('1. e4 { Best. [%csl Ge4] } e5 2. Nf3 (2. Bc4) Nc6 3. c3 *', '1. e4 c5 2. Nf3 *');
    const back = rep.addLines(rep.emptyRepertoire('white'), white(rep.repertoirePgn(r)), 'x').rep;
    expect(text(back)).toEqual(text(r));
    expect(back.nodes[rep.START][0]).toMatchObject({ note: 'Best.', shapes: [{ color: 'green', from: 'e4', to: 'e4' }] });
    expect(rep.alternates(back)).toHaveLength(1);
  });
  it('goes into backups, and damage there is cleaned up', () => {
    const r = build('1. e4 e5 2. Nf3 (2. Bc4) *');
    const file = JSON.parse(writeBackup([], [r]));
    expect(readBackup(JSON.stringify(file)).repertoires[0].nodes).toEqual(r.nodes);
    file.repertoires[0].nodes[rep.START].push({ uci: 'e2e5' }, { uci: 'd2d4' }, 7);
    const fixed = readBackup(JSON.stringify(file)).repertoires[0];
    expect(fixed.nodes[rep.START].map(m => [m.uci, !!m.off])).toEqual([['e2e4', false], ['d2d4', true]]);
    const old = readBackup(JSON.stringify({ ...file, version: 1, cards: undefined, repertoires: undefined }));
    expect(old.memory).toBeNull();
    expect(old.repertoires.every(rep.isEmpty)).toBe(true);
  });
});
