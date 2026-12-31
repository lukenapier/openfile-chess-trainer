import { Chess } from 'chessops/chess';
import { INITIAL_FEN, parseFen } from 'chessops/fen';
import { ChildNode, defaultHeaders, makeComment, makePgn, Node, type PgnNodeData } from 'chessops/pgn';
import type { Color } from 'chessops/types';
import { parseSquare } from 'chessops/util';
import { cardsOf, fenBefore, hash, moveText, positionKey, stepFromUci, withoutRepeats, type Chapter, type Line, type ParsedPgn, type Shape, type Step } from './lines';
import type { IndexedLine } from './library';
import openings from './openings.json';

export interface RepMove {
  uci: string;
  /** On the user's turn, an alternate: known, but not drilled. On the opponent's, a reply left out of drills. */
  off?: boolean;
  note: string;
  shapes: Shape[];
  /** Which of `sources` it came from. */
  source: number;
}

/**
 * Everything the user plays with one colour, stored by position rather than as a list of lines.
 * Lines that reach the same position by different routes share what follows, and each position
 * where it's the user's turn has exactly one move that isn't `off`.
 */
export interface Repertoire {
  side: Color;
  nodes: Record<string, RepMove[]>;
  sources: string[];
  picked: string[] | null;
  /** 0 until something is added. */
  changed: number;
}

export const START = positionKey(INITIAL_FEN);
export const YOU = 'You';

export const emptyRepertoire = (side: Color): Repertoire => ({ side, nodes: {}, sources: [], picked: null, changed: 0 });
export const isEmpty = (rep: Repertoire): boolean => !rep.nodes[START]?.length;

export interface Branch {
  move: RepMove;
  step: Step;
  /** The position it leads to. */
  to: string;
}
export interface Place {
  key: string;
  fen: string;
  turn: Color;
  branches: Branch[];
}

const maps = new WeakMap<Repertoire['nodes'], Map<string, Place>>();

/** Every position that can be reached, with its moves worked out. Moves that aren't legal are ignored. */
export function places(rep: Repertoire): Map<string, Place> {
  const known = maps.get(rep.nodes);
  if (known) return known;
  const found = new Map<string, Place>();
  const queue: { key: string; fen: string }[] = [{ key: START, fen: INITIAL_FEN }];
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { key, fen } = next;
    if (found.has(key)) continue;
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const branches = (rep.nodes[key] ?? []).flatMap((move): Branch[] => {
      const step = stepFromUci(pos.clone(), move.uci, move);
      return step ? [{ move, step, to: positionKey(step.fen) }] : [];
    });
    found.set(key, { key, fen, turn: pos.turn, branches });
    for (const b of branches) queue.push({ key: b.to, fen: b.step.fen });
  }
  maps.set(rep.nodes, found);
  return found;
}

/** The move the user plays here, if they've settled on one. */
export const mainAt = (rep: Repertoire, key: string): Branch | undefined => places(rep).get(key)?.branches.find(b => !b.move.off);

const named: { names: string[]; at: Record<string, number> } = openings;
export const openingAt = (key: string): string | undefined => named.names[named.at[hash(key)]];
/** The last name a line of moves passes through. */
export const openingOf = (steps: Step[]): string | undefined =>
  steps.map(s => openingAt(positionKey(s.fen))).findLast(name => name);

const studies = new WeakMap<Repertoire['nodes'], ParsedPgn>();

/** The repertoire as lines, grouped by opening, in the same shape as a study so every room can use it. */
export function asStudy(rep: Repertoire): ParsedPgn {
  const known = studies.get(rep.nodes);
  if (known) return known;
  const all = places(rep);
  const lines: Line[] = [];
  const opened = new Set<string>();

  const finish = (steps: Step[]) => {
    const end = steps.findLastIndex(s => s.color === rep.side) + 1;
    if (!end) return;
    const kept = steps.slice(0, end);
    const id = hash(`${rep.side}|${START}|${kept.map(s => s.uci).join(' ')}`);
    lines.push({ id, key: `rep-${id}`, side: rep.side, chapter: '', startFen: INITIAL_FEN, steps: kept, tail: [] });
  };
  // Each position is opened up once. Another route into it stops after the user's next move there.
  const visit = (key: string, steps: Step[]) => {
    const place = all.get(key);
    const next = place?.branches.filter(b => !b.move.off) ?? [];
    if (!next.length) return finish(steps);
    if (opened.has(key)) return finish(place!.turn === rep.side ? [...steps, next[0].step] : steps);
    opened.add(key);
    for (const b of place!.turn === rep.side ? next.slice(0, 1) : next) visit(b.to, [...steps, b.step]);
  };
  visit(START, []);

  const chapters = new Map<string, Chapter>();
  for (const line of withoutRepeats(lines)) {
    const name = openingOf(line.steps)?.split(':')[0] ?? moveText({ ...line, steps: line.steps.slice(0, 3) });
    line.chapter = name;
    const chapter = chapters.get(name);
    if (chapter) chapter.learn.push(line);
    else chapters.set(name, { key: name, index: chapters.size, name, game: false, intro: { note: '', shapes: [] }, learn: [line], drill: [] });
  }
  for (const c of chapters.values()) c.drill = c.learn;
  const study: ParsedPgn = {
    title: `${rep.side === 'white' ? 'White' : 'Black'} repertoire`,
    author: '',
    orientation: rep.side,
    url: '',
    chapters: [...chapters.values()],
    lines: [...chapters.values()].flatMap(c => c.drill),
    problems: [],
  };
  studies.set(rep.nodes, study);
  return study;
}

export const indexOf = (rep: Repertoire): IndexedLine[] =>
  asStudy(rep).lines.map(l => ({ id: l.id, key: l.key, text: moveText(l), game: false, cards: cardsOf(l) }));

/** Alternates as one-move lines, so playing one in a drill is recognised rather than marked wrong. */
export const alternates = (rep: Repertoire): Line[] =>
  [...places(rep).values()]
    .filter(p => p.turn === rep.side)
    .flatMap(p =>
      p.branches
        .filter(b => b.move.off)
        .map(b => ({ id: b.step.card, key: `alt-${b.step.card}`, side: rep.side, chapter: '', startFen: p.fen, steps: [b.step], tail: [] })),
    );

/** A position where there's more than one move to pick from. */
export interface Decision {
  key: string;
  /** The moves leading there. */
  before: Step[];
  options: Step[];
  /** UCI of the move that's played now. */
  main: string;
}

/** Positions the user will meet where they have alternates, nearest the start first. */
export function decisions(rep: Repertoire): Decision[] {
  const all = places(rep);
  const seen = new Set<string>();
  const found: Decision[] = [];
  const queue: { key: string; before: Step[] }[] = [{ key: START, before: [] }];
  for (let i = 0; i < queue.length; i++) {
    const { key, before } = queue[i];
    if (seen.has(key)) continue;
    seen.add(key);
    const place = all.get(key);
    if (!place) continue;
    const live = place.branches.filter(b => !b.move.off);
    if (place.turn === rep.side && place.branches.length > 1 && live[0])
      found.push({ key, before, options: place.branches.map(b => b.step), main: live[0].step.uci });
    for (const b of live) queue.push({ key: b.to, before: [...before, b.step] });
  }
  return found;
}

export interface Merge {
  rep: Repertoire;
  /** How many more lines there are to drill. */
  added: number;
  /** Lines the repertoire had already. */
  already: number;
  /** Lines that start from a position the repertoire never reaches. */
  loose: number;
  /** Where the new lines play something the repertoire hasn't got in a position it already answers. */
  clashes: Decision[];
  /** Positions where the added lines themselves give the user a choice. The first is used. */
  choices: number;
}

/** Copies the moves at a position before changing them, so earlier versions stay as they were. */
function editor(rep: Repertoire) {
  const nodes = { ...rep.nodes };
  const copied = new Set<string>();
  const at = (key: string): RepMove[] => {
    if (!copied.has(key)) {
      copied.add(key);
      nodes[key] = (nodes[key] ?? []).map(m => ({ ...m }));
    }
    return nodes[key];
  };
  return { nodes, at, done: (part: Partial<Repertoire> = {}): Repertoire => ({ ...rep, nodes, changed: Date.now(), ...part }) };
}

const promote = (moves: RepMove[], uci: string) => {
  for (const m of moves) {
    if (m.uci === uci) delete m.off;
    else m.off = true;
  }
};

/**
 * Adds lines to a repertoire. Where they disagree with it, the move already there stays unless
 * `take` lists that position; the other move is kept as an alternate.
 */
export function addLines(rep: Repertoire, lines: Line[], source: string, take: ReadonlySet<string> = new Set()): Merge {
  const edit = editor(rep);
  const sources = rep.sources.includes(source) ? rep.sources : [...rep.sources, source];
  const from = sources.indexOf(source);
  const reached = new Set(places(rep).keys());
  const clashes = new Map<string, Decision>();
  const choices = new Set<string>();
  let already = 0;
  let loose = 0;

  for (const line of lines) {
    if (!reached.has(positionKey(line.startFen))) {
      loose++;
      continue;
    }
    let changed = false;
    line.steps.forEach((step, ply) => {
      const key = positionKey(fenBefore(line, ply));
      const moves = edit.at(key);
      const users = step.color === rep.side;
      const settled = users ? mainAt(rep, key) : undefined;
      // An alternate that's already there has been decided on before, so it isn't raised again.
      if (settled && settled.step.uci !== step.uci && !clashes.has(key) && !rep.nodes[key].some(m => m.uci === step.uci))
        clashes.set(key, { key, before: line.steps.slice(0, ply), options: [settled.step, step], main: settled.step.uci });
      const same = moves.find(m => m.uci === step.uci);
      if (same) {
        if (!same.note) same.note = step.note;
        if (!same.shapes.length) same.shapes = step.shapes;
        if (users && same.off && !settled) choices.add(key);
      } else {
        changed = true;
        const other = users && moves.some(m => !m.off);
        if (other && !settled) choices.add(key);
        moves.push({ uci: step.uci, note: step.note, shapes: step.shapes, source: from, ...(other && { off: true }) });
      }
      reached.add(positionKey(step.fen));
    });
    if (!changed) already++;
  }
  for (const [key, clash] of clashes) if (take.has(key)) promote(edit.at(key), clash.options[1].uci);

  const next = edit.done({ sources });
  const before = new Set(asStudy(rep).lines.map(l => l.id));
  const added = asStudy(next).lines.filter(l => !before.has(l.id)).length;
  return { rep: next, added, already, loose, clashes: [...clashes.values()], choices: decisions(next).filter(d => choices.has(d.key)).length };
}

/** Adds moves played on the board, making them the user's choice or keeping them as alternates. */
export function addPath(rep: Repertoire, steps: Step[], main: boolean): Repertoire {
  const line: Line = { id: '', key: '', side: rep.side, chapter: '', startFen: INITIAL_FEN, steps, tail: [] };
  const { rep: next } = addLines(rep, [line], YOU);
  if (!main) return next;
  const edit = editor(next);
  steps.forEach((step, ply) => {
    if (step.color === rep.side) promote(edit.at(positionKey(fenBefore(line, ply))), step.uci);
  });
  return edit.done();
}

/** Makes this the move the user plays here. The others become alternates. */
export function makeMain(rep: Repertoire, key: string, uci: string): Repertoire {
  const edit = editor(rep);
  promote(edit.at(key), uci);
  return edit.done();
}

/** Leaves an opponent's reply out of drills, or brings it back. */
export function leaveOut(rep: Repertoire, key: string, uci: string, off: boolean): Repertoire {
  const edit = editor(rep);
  for (const m of edit.at(key)) if (m.uci === uci) off ? (m.off = true) : delete m.off;
  return edit.done();
}

export function writeNote(rep: Repertoire, key: string, uci: string, note: string): Repertoire {
  const edit = editor(rep);
  for (const m of edit.at(key)) if (m.uci === uci) m.note = note;
  return edit.done();
}

/** Takes out a move and everything only it led to. */
export function removeMove(rep: Repertoire, key: string, uci: string): Repertoire {
  const edit = editor(rep);
  const left = edit.at(key).filter(m => m.uci !== uci);
  const users = places(rep).get(key)?.turn === rep.side;
  if (users && left.length && left.every(m => m.off)) delete left[0].off;
  edit.nodes[key] = left;
  return tidy(edit.done());
}

/** Drops moves that aren't legal, positions nothing leads to, and any second main move. */
export function tidy(rep: Repertoire): Repertoire {
  const nodes: Repertoire['nodes'] = {};
  for (const place of places({ ...rep, nodes: { ...rep.nodes } }).values()) {
    if (!place.branches.length) continue;
    const moves = place.branches.map(b => b.move);
    const mains = moves.filter(m => !m.off);
    nodes[place.key] =
      place.turn !== rep.side || mains.length === 1 ? moves : moves.map((m, i) => (m === (mains[0] ?? moves[0]) ? { ...m, off: undefined } : { ...moves[i], off: true }));
  }
  return { ...rep, nodes };
}

/** How many moves the user has to know from here on, and how many of those `known` says yes to. */
export function below(rep: Repertoire, key: string, known: (card: string) => boolean): { moves: number; known: number } {
  const all = places(rep);
  const seen = new Set<string>();
  const queue = [key];
  let moves = 0;
  let good = 0;
  for (let at = queue.pop(); at; at = queue.pop()) {
    if (seen.has(at)) continue;
    seen.add(at);
    const place = all.get(at);
    for (const b of place?.branches ?? []) {
      if (b.move.off) continue;
      if (place!.turn === rep.side) {
        moves++;
        if (known(b.step.card)) good++;
      }
      queue.push(b.to);
    }
  }
  return { moves, known: good };
}

/** Every line that goes on from a position, beginning there. */
export const linesFrom = (rep: Repertoire, key: string): Line[] =>
  asStudy(rep).lines.flatMap(l => {
    const from = l.steps.findIndex((_, ply) => positionKey(fenBefore(l, ply)) === key);
    return from < 0 ? [] : [{ ...l, from }];
  });

/** The whole tree as one PGN, alternates included as variations. */
export function repertoirePgn(rep: Repertoire): string {
  const all = places(rep);
  const root = new Node<PgnNodeData>();
  const opened = new Set<string>();
  const queue: { node: Node<PgnNodeData>; key: string }[] = [{ node: root, key: START }];
  for (let next = queue.pop(); next; next = queue.pop()) {
    if (opened.has(next.key)) continue;
    opened.add(next.key);
    const branches = [...(all.get(next.key)?.branches ?? [])].sort((a, b) => Number(!!a.move.off) - Number(!!b.move.off));
    const children = branches.map(({ step, to }) => {
      const shapes = step.shapes.map(s => ({ color: s.color, from: parseSquare(s.from), to: parseSquare(s.to) }));
      const comment = step.note || shapes.length ? [makeComment({ text: step.note, shapes })] : [];
      const child = new ChildNode<PgnNodeData>({ san: step.san, comments: comment });
      next!.node.children.push(child);
      return { node: child, key: to };
    });
    queue.push(...children.reverse());
  }
  const headers = defaultHeaders();
  headers.set('Event', asStudy(rep).title);
  headers.set('Orientation', rep.side);
  return makePgn({ headers, moves: root });
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const COLORS = ['green', 'red', 'yellow', 'blue'];
const isSquare = (v: unknown): boolean => typeof v === 'string' && /^[a-h][1-8]$/.test(v);

/** Reads a repertoire from a backup, trusting nothing in it. */
export function readRepertoire(raw: unknown, side: Color): Repertoire {
  const empty = emptyRepertoire(side);
  if (!isObject(raw) || !isObject(raw.nodes)) return empty;
  const nodes = Object.fromEntries(
    Object.entries(raw.nodes).map(([key, moves]) => [
      key,
      (Array.isArray(moves) ? moves : []).flatMap((m): RepMove[] => {
        if (!isObject(m) || typeof m.uci !== 'string') return [];
        const shapes = (Array.isArray(m.shapes) ? m.shapes : []).filter(
          (s): s is Shape => isObject(s) && COLORS.includes(String(s.color)) && isSquare(s.from) && isSquare(s.to),
        );
        const source = typeof m.source === 'number' ? m.source : 0;
        return [{ uci: m.uci, note: typeof m.note === 'string' ? m.note : '', shapes, source, ...(m.off === true && { off: true }) }];
      }),
    ]),
  );
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  return tidy({
    ...empty,
    nodes,
    sources: strings(raw.sources),
    picked: Array.isArray(raw.picked) ? strings(raw.picked) : null,
    changed: typeof raw.changed === 'number' ? raw.changed : 0,
  });
}
