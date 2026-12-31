import type { Color } from 'chessops/types';
import { restoreBackup, writeBackup } from '../core/backup';
import type { HammerOptions } from '../core/hammer';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  describeUpdate,
  forgetOldCourse,
  library,
  makeStudy,
  oldCourse,
  parseSaved,
  type SavedStudy,
} from '../core/library';
import { cardsOf, linesFromPgn, withoutRepeats, type Line, type ParsedPgn, type Step } from '../core/lines';
import type { Progress } from '../core/mastery';
import { fromLines, lineMemory, remember, unscheduled, type Memory, type Outcome } from '../core/memory';
import { fetchStudy, finishSignIn } from '../core/lichess';
import { findStudyId, studyId } from '../core/notes';
import { pickedKeys } from '../core/picks';
import { interleave, joinPlans, planLines, type Plan, type PlannedLine } from '../core/plan';
import { alternates, asStudy, decisions, emptyRepertoire, indexOf, isEmpty, makeMain, repertoirePgn, type Repertoire } from '../core/repertoire';
import { isSpotLine, missedSpot, solvedSpot, spotLines, upgradeSpots, type Spots } from '../core/spots';
import { store, type Settings } from '../core/store';
import { AddTo } from './AddTo';
import { Choose } from './Choose';
import { Explore } from './Explore';
import { Find } from './Find';
import { HammerRoom } from './HammerRoom';
import { Home } from './Home';
import { Learn } from './Learn';
import { LearnRoom, nextToLearn } from './LearnRoom';
import { LineSheet } from './LineSheet';
import { Mix } from './Mix';
import { installPieces } from './pieces';
import { onShared, onSignIn, saveFile, matchBars } from './platform';
import { Preview } from './Preview';
import { RepPage, Sources } from './RepPage';
import { SettingsPage } from './SettingsPage';
import { setVolume } from './sound';
import { Study } from './Study';
import { Trainer } from './Trainer';

export type ChangeSettings = (change: Partial<Settings>) => void;
type Screen =
  | 'home' | 'preview' | 'study' | 'learn' | 'hammer' | 'find' | 'mix' | 'settings'
  // One colour's repertoire, and the ways into it.
  | 'rep' | 'explore' | 'sources' | 'add-to' | 'choices' | 'rep-learn' | 'rep-hammer';
type Reps = Record<Color, Repertoire>;
const SIDES: Color[] = ['white', 'black'];
/** What's on the board, if anything. It covers the screen it was opened from. */
type Playing = { room: 'learn'; line: Line; study: ParsedPgn; side: Color } | { room: 'hammer'; title: string; lines: Line[]; known: Line[]; order: HammerOptions['order'] };

const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** Restoring a backup replaces everything, so the app simply starts again from storage. */
export function App() {
  const [run, setRun] = useState(0);
  return <Main key={run} startAgain={() => setRun(run + 1)} />;
}

function Main({ startAgain }: { startAgain: () => void }) {
  const [studies, setStudies] = useState<SavedStudy[] | null>(null);
  const [currentId, setCurrentId] = useState('');
  const [screen, setScreen] = useState<Screen>('home');
  const [playing, setPlaying] = useState<Playing | null>(null);
  /** The study being looked over before it's added, or `old` when changing one already here. */
  const [draft, setDraft] = useState<{ pgn: string; old?: SavedStudy } | null>(null);
  const [settings, setSettings] = useState<Settings>(store.settings);
  const [progress, setProgress] = useState<Record<string, Progress>>(store.progress);
  const [learned, setLearned] = useState(() => new Set(store.learned()));
  const [memory, setMemory] = useState<Record<string, Memory>>(() => store.memory() ?? {});
  const [started, setStarted] = useState(store.started);
  const [reps, setReps] = useState<Reps>({ white: emptyRepertoire('white'), black: emptyRepertoire('black') });
  /** Which repertoire is open. */
  const [side, setSide] = useState<Color>('white');
  /** The repertoire as it was before the last change. */
  const [before, setBefore] = useState<Repertoire | null>(null);
  /** How the last Lichess sign-in went. The count makes the page start afresh with it. */
  const [signIn, setSignIn] = useState({ problem: '', count: 0 });
  const [news, setNews] = useState('');
  /** The moves on the Explore board. */
  const [path, setPath] = useState<Step[]>([]);
  /** What's being added to a repertoire, and where to go back to. */
  const [adding, setAdding] = useState<{ study: string; only?: string; side?: Color; from: Screen } | null>(null);
  /** A new study is being fetched for this repertoire. */
  const [fetching, setFetching] = useState<Color | null>(null);
  /** Positions already looked at in the chooser. */
  const [decided, setDecided] = useState<ReadonlySet<string>>(new Set());
  const [spots, setSpots] = useState<Spots>(store.spots);
  const [days, setDays] = useState(store.days);
  /** The line whose details are open. */
  const [sheet, setSheet] = useState<Line | null>(null);
  /** A study link shared to the app from somewhere else. */
  const [shared, setShared] = useState('');
  const [unsaved, setUnsaved] = useState(false);
  const sessions = useRef(0);

  useEffect(() => {
    void (async () => {
      const saved = await library.all();
      const old = oldCourse(store.learned());
      if (old) {
        if (!saved.some(s => s.id === old.study.id)) saved.push(old.study);
        setLearned(new Set(old.learned));
        // Only let go of the old copy once the new one is safely stored.
        if ((await library.save(old.study)) && store.saveLearned(old.learned)) forgetOldCourse();
      }
      const own = await library.repertoires();
      setReps(old => ({ ...old, ...Object.fromEntries(own.map(r => [r.side, r])) }));
      if (!store.memory()) {
        // From before moves had their own memory: hand each line's to its moves.
        const now = Date.now();
        const byLine = store.lineMemory();
        for (const [id, p] of Object.entries(store.progress())) if (p.reps) byLine[id] ??= unscheduled(now);
        store.saveLineMemory(byLine);
        const index = saved.flatMap(s => s.index);
        setMemory(fromLines(index, byLine, {}));
        setSpots(old => upgradeSpots(old, index));
      }
      setStudies(saved.sort((a, b) => b.lastOpened - a.lastOpened));
    })();
  }, []);

  const current = studies?.find(s => s.id === currentId) ?? studies?.[0];
  const study = useMemo(
    () => (current ? parseSaved(current) : null),
    [current?.pgn, current?.side, current?.skipped],
  );

  useEffect(() => {
    setVolume(settings.sound);
    store.saveSettings(settings);
    const root = document.documentElement;
    root.dataset.look = settings.look;
    root.dataset.board = settings.board;
    root.style.fontSize = `${settings.textSize * 100}%`;
  }, [settings]);
  useEffect(
    () =>
      onShared(text => {
        const id = findStudyId(text);
        setShared(id ? `https://lichess.org/study/${id}` : text);
        setPlaying(null);
        setDraft(null);
        setScreen('find');
      }),
    [],
  );
  useEffect(
    () =>
      onSignIn(address => {
        void finishSignIn(address).then(done => {
          if (!done) return;
          setShared(done.link);
          setSignIn(old => ({ problem: done.problem, count: old.count + 1 }));
          setPlaying(null);
          setDraft(null);
          setScreen('find');
        });
      }),
    [],
  );
  useEffect(matchBars, [playing, screen, draft, settings.look]);
  useEffect(() => installPieces(settings.pieces), [settings.pieces]);
  useEffect(() => void store.saveProgress(progress), [progress]);
  const loaded = !!studies;
  useEffect(() => {
    if (loaded) store.saveMemory(memory);
  }, [memory, loaded]);
  useEffect(() => void store.saveStarted(started), [started]);
  useEffect(() => void store.saveSpots(spots), [spots]);
  useEffect(() => void store.saveDays(days), [days]);
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would call as cleanup.
    scrollTo(0, 0);
  }, [screen, playing]);

  const change: ChangeSettings = next => setSettings(old => ({ ...old, ...next }));
  /** Stores a study and moves it to the top of the library. */
  const keep = async (saved: SavedStudy, replaces = saved.id) => {
    setStudies(old => [saved, ...(old ?? []).filter(s => s.id !== saved.id && s.id !== replaces)]);
    setCurrentId(saved.id);
    const stored = await library.save(saved);
    setUnsaved(!stored);
    if (stored && replaces !== saved.id) await library.remove(replaces);
  };
  /** Changes a repertoire, keeping the last version so it can be undone. */
  const saveRep = (next: Repertoire, said = '') => {
    setBefore(reps[next.side]);
    setNews(said);
    setReps(old => ({ ...old, [next.side]: next }));
    void library.saveRepertoire(next).then(ok => setUnsaved(!ok));
    void navigator.storage?.persist?.().catch(() => false);
  };
  const undo =
    before?.side === side
      ? () => {
          saveRep(before, 'Undone.');
          setBefore(null);
        }
      : undefined;
  const openRep = (which: Color) => {
    if (which !== side) setPath([]);
    setSide(which);
    setNews('');
    setBefore(null);
    setScreen('rep');
  };
  const addTo = (study: string, from: Screen, part: { only?: string; side?: Color } = {}) => {
    setSheet(null);
    setAdding({ study, from, ...part });
    setScreen('add-to');
  };
  const update = (part: Partial<SavedStudy>) => current && void keep({ ...current, ...part });

  const openStudy = (id: string) => {
    const saved = studies?.find(s => s.id === id);
    if (!saved) return;
    void keep({ ...saved, lastOpened: Date.now() });
    setScreen('study');
  };
  const preview = (pgn: string) => {
    setShared('');
    setDraft({ pgn });
    setScreen('preview');
  };
  const finishPreview = (side: Color, skipped: string[]) => {
    if (!draft) return;
    const fresh = makeStudy(draft.pgn, side, skipped);
    const old = draft.old ?? studies?.find(s => s.id === fresh.id);
    // Lines belong to a side, so picks can't carry over when it changes.
    const kept = old && { ...old, picked: old.side === side ? old.picked : null, lastOpened: Date.now() };
    const made = makeStudy(draft.pgn, side, skipped, kept);
    void keep(made, draft.old?.id);
    // Someone adding a study again picks up where they left off.
    setMemory(was => fromLines(made.index, store.lineMemory(), was));
    // Ask the browser not to clear studies when space runs low.
    void navigator.storage?.persist?.().catch(() => false);
    setDraft(null);
    if (fetching) {
      setAdding({ study: made.id, side: fetching, from: 'sources' });
      setFetching(null);
      setScreen('add-to');
    } else setScreen('study');
  };
  const refresh = async (): Promise<string> => {
    const id = study && studyId(study.url);
    if (!current || !id) return '';
    const pgn = await fetchStudy(id);
    if (!linesFromPgn(pgn, current.side).lines.length) throw new Error('The study on Lichess has no moves now, so your copy was kept.');
    const next = makeStudy(pgn, current.side, current.skipped, current);
    await keep(next, current.id);
    return describeUpdate(current, next);
  };
  const remove = () => {
    if (!current) return;
    setStudies(old => (old ?? []).filter(s => s.id !== current.id));
    void library.remove(current.id);
    setCurrentId('');
    setScreen('home');
  };

  const record = (line: Line, moves: [string, Outcome][], outcome?: Outcome) => {
    const now = Date.now();
    if (moves.some(([card]) => !memory[card]))
      setStarted(old => ({ day: today(), lines: (old.day === today() ? old.lines : 0) + 1 }));
    setMemory(old => {
      const next = { ...old };
      for (const [card, how] of moves) next[card] = remember(next[card], how, now);
      return next;
    });
    setSpots(old => moves.reduce((all, [card, how]) => (how === 'missed' ? missedSpot(all, card) : how === 'recalled' ? solvedSpot(all, card) : all), old));
    if (!outcome) return;
    setDays(old => ({ ...old, [today()]: (old[today()] ?? 0) + 1 }));
    // A trouble spot is one move, not a rep of its line.
    if (isSpotLine(line)) return;
    setProgress(old => {
      const was = old[line.id] ?? { reps: 0, clean: 0 };
      return { ...old, [line.id]: { reps: was.reps + 1, clean: was.clean + (outcome !== 'missed' ? 1 : 0) } };
    });
  };
  const forget = (lines: { id: string; cards: string[] }[]) => {
    const without = <T,>(old: Record<string, T>, gone: Set<string>) => Object.fromEntries(Object.entries(old).filter(([k]) => !gone.has(k)));
    const ids = new Set(lines.map(l => l.id));
    const cards = new Set(lines.flatMap(l => l.cards));
    setProgress(old => without(old, ids));
    setMemory(old => without(old, cards));
    setSpots(old => without(old, cards));
    store.saveLineMemory(without(store.lineMemory(), ids));
  };
  const markLearned = (key: string) =>
    setLearned(old => {
      if (old.has(key)) return old;
      const next = new Set(old).add(key);
      store.saveLearned([...next]);
      return next;
    });
  const learn = (line: Line) => {
    if (!study || !current) return;
    update({ room: 'learn', lastOpened: Date.now() });
    setPlaying({ room: 'learn', line, study, side: current.side });
  };
  const play = (session: Omit<Extract<Playing, { room: 'hammer' }>, 'room'>) => {
    if (!session.lines.length) return;
    sessions.current++;
    setSheet(null);
    setPlaying({ room: 'hammer', ...session });
  };
  const hammer = (lines: Line[], known = study?.lines ?? []) => {
    update({ room: 'hammer', lastOpened: Date.now() });
    // Chapters overlap, so drop lines that would only repeat another one's moves.
    play({ title: 'Hammer', lines: withoutRepeats(lines), known, order: settings.shuffled ? 'shuffle' : 'turn' });
  };
  const hammerPicked = () => {
    if (!study || !current) return;
    const keys = pickedKeys(study, current.picked, current.off);
    hammer(study.lines.filter(l => keys.has(l.key)));
  };

  // Everything below can draw on several places at once.
  const all = studies ?? [];
  const room = Math.max(0, settings.newPerDay - (started.day === today() ? started.lines : 0));
  const repPlans = useMemo(() => {
    const plan = (which: Color) => planLines(asStudy(reps[which]).lines, memory, room, Date.now());
    return { white: plan('white'), black: plan('black') };
  }, [reps, memory, room]);
  const plan = joinPlans([repPlans.white, repPlans.black], room);
  const studyPlan = useMemo(() => {
    if (screen !== 'study' || !study || !current) return null;
    const usable = study.chapters.filter(c => !c.game).flatMap(c => c.drill.filter(l => !current.off.includes(l.key)));
    return planLines(usable, memory, room, Date.now());
  }, [screen, study, current?.off, memory, room]);
  const knownIn = (rep: Repertoire) => [...asStudy(rep).lines, ...alternates(rep)];
  const review = (what: Plan, known: Line[], title: string) =>
    play({ title, order: 'recall', known, lines: interleave(what.fading, what.fresh).map(t => t.line) });

  const allPlaces = [
    ...SIDES.filter(which => !isEmpty(reps[which])).map(which => ({
      id: `rep-${which}`,
      title: asStudy(reps[which]).title,
      side: which,
      index: indexOf(reps[which]),
      off: [] as string[],
      repertoire: true,
    })),
    ...all.map(s => ({ id: s.id, title: s.title, side: s.side, index: s.index, off: s.off, repertoire: false })),
  ];
  const find = (planned: PlannedLine[]) => {
    const wanted = new Set(planned.map(l => l.from));
    const lines = new Map<string, Line[]>([
      ...SIDES.map((which): [string, Line[]] => [`rep-${which}`, wanted.has(`rep-${which}`) ? knownIn(reps[which]) : []]),
      ...all.filter(s => wanted.has(s.id)).map((s): [string, Line[]] => [s.id, parseSaved(s).lines]),
    ]);
    return {
      lines: planned.flatMap(l => lines.get(l.from)?.find(line => line.key === l.key) ?? []),
      known: [...lines.values()].flat(),
    };
  };
  const drillable = new Set(allPlaces.flatMap(p => p.index.flatMap(l => l.cards)));
  const troubled = Object.keys(spots).filter(card => drillable.has(card));
  const startSpots = () => {
    // One line for each spot is enough, the repertoire's own where there is one.
    const left = new Set(troubled);
    const chosen = allPlaces.flatMap(p =>
      p.index.flatMap((l): PlannedLine[] => {
        const hits = l.cards.filter(c => left.has(c));
        for (const c of hits) left.delete(c);
        return hits.length ? [{ ...l, from: p.id }] : [];
      }),
    );
    const { lines, known } = find(chosen);
    play({ title: 'Trouble spots cleared', order: 'recall', known, lines: spotLines(lines, spots) });
  };

  // Storage answers within a frame or two; don't flash an empty library meanwhile.
  if (!studies) return null;

  // Sessions can mix studies, so they don't depend on which one is open.
  if (playing?.room === 'hammer')
    return (
      <Trainer
        key={sessions.current}
        title={playing.title}
        lines={playing.lines}
        known={playing.known}
        order={playing.order}
        settings={settings}
        change={change}
        progress={progress}
        memory={memory}
        record={record}
        exit={() => setPlaying(null)}
      />
    );
  if (playing?.room === 'learn')
    return (
      <Learn
        study={playing.study}
        line={playing.line}
        go={line => (playing.study === study ? learn(line) : setPlaying({ ...playing, line }))}
        side={playing.side}
        settings={settings}
        learned={learned}
        markLearned={markLearned}
        hammer={lines => (playing.study === study ? hammer(lines) : play({ title: 'Hammer', order: 'turn', lines, known: knownIn(reps[playing.side]) }))}
        exit={() => setPlaying(null)}
      />
    );
  const home = () => {
    setSignIn(old => ({ ...old, problem: '' }));
    setFetching(null);
    setShared('');
    setScreen('home');
  };
  if (screen === 'find') return <Find key={`${shared} ${signIn.count}`} shared={shared} problem={signIn.problem} preview={preview} back={() => (fetching ? setScreen('sources') : home())} />;
  if (screen === 'mix')
    return (
      <Mix places={allPlaces} memory={memory} back={home} start={lines => play({ title: 'Shuffle', order: 'shuffle', ...find(lines) })} />
    );
  if (screen === 'settings')
    return (
      <SettingsPage
        settings={settings}
        change={change}
        save={() => saveFile(`openfile-backup-${today()}.json`, writeBackup(studies, SIDES.map(which => reps[which])), 'application/json')}
        restore={async backup => {
          if (!(await restoreBackup(backup))) throw new Error("There isn't enough room to restore all of that backup.");
          startAgain();
        }}
        back={home}
      />
    );
  if (screen === 'preview' && draft)
    return (
      <Preview
        pgn={draft.pgn}
        old={draft.old}
        add={finishPreview}
        back={() => {
          setScreen(draft.old ? 'study' : fetching ? 'find' : 'home');
          setDraft(null);
        }}
      />
    );
  const rep = reps[side];
  const toRep = () => setScreen('rep');
  const source = adding && studies.find(s => s.id === adding.study);
  if (screen === 'add-to' && adding && source)
    return (
      <AddTo
        key={adding.study}
        study={source}
        only={adding.only}
        side={adding.side}
        reps={reps}
        motion={settings.motion}
        back={() => setScreen(adding.from)}
        add={merge => {
          const which = merge.rep.side;
          if (which !== side) setPath([]);
          setSide(which);
          saveRep(merge.rep, merge.added ? `Added ${merge.added} ${merge.added === 1 ? 'line' : 'lines'} from ${source.title}.` : `Updated from ${source.title}.`);
          setScreen('rep');
        }}
      />
    );
  if (screen === 'rep')
    return (
      <RepPage
        key={side}
        rep={rep}
        plan={repPlans[side]}
        memory={memory}
        unsaved={unsaved}
        message={news}
        undo={undo}
        review={() => review(repPlans[side], knownIn(rep), 'Done for today')}
        enter={to => {
          setNews('');
          setDecided(new Set());
          setScreen(to === 'learn' ? 'rep-learn' : to === 'hammer' ? 'rep-hammer' : to);
        }}
        savePgn={() => void saveFile(`${asStudy(rep).title}.pgn`, repertoirePgn(rep), 'application/x-chess-pgn')}
        clear={() => {
          setPath([]);
          saveRep(emptyRepertoire(side), 'Emptied.');
        }}
        back={home}
      />
    );
  if (screen === 'explore')
    return (
      <Explore
        rep={rep}
        save={next => saveRep(next)}
        undo={undo}
        memory={memory}
        settings={settings}
        path={path}
        setPath={setPath}
        drill={lines => play({ title: 'Hammer', order: settings.shuffled ? 'shuffle' : 'turn', lines, known: knownIn(rep) })}
        back={toRep}
      />
    );
  if (screen === 'sources')
    return (
      <Sources
        side={side}
        studies={studies}
        pick={id => addTo(id, 'sources', { side })}
        find={() => {
          setFetching(side);
          setScreen('find');
        }}
        back={toRep}
      />
    );
  if (screen === 'choices') {
    const items = decisions(rep).filter(d => !decided.has(d.key));
    if (items.length)
      return (
        <Choose
          title="Choose your moves"
          side={side}
          items={items}
          label={(item, step) => (step.uci === item.main ? 'You play this' : 'Alternate')}
          pick={(item, uci) => {
            setDecided(old => new Set(old).add(item.key));
            if (uci !== item.main) saveRep(makeMain(rep, item.key, uci));
          }}
          stop="Done"
          motion={settings.motion}
          back={toRep}
        />
      );
  }
  if (screen === 'rep-learn' || screen === 'rep-hammer') {
    const whole = asStudy(rep);
    const read = (line: Line) => {
      setSheet(null);
      setPlaying({ room: 'learn', line, study: whole, side });
    };
    const drill = (lines: Line[]) => play({ title: 'Hammer', order: settings.shuffled ? 'shuffle' : 'turn', lines, known: knownIn(rep) });
    if (screen === 'rep-learn') return <LearnRoom study={whole} learned={learned} learn={read} back={toRep} />;
    // Everything, until someone picks. Lines that have changed since then drop out by themselves.
    const picks = rep.picked ?? whole.lines.map(l => l.key);
    return (
      <>
        <HammerRoom
          study={whole}
          saved={picks}
          pick={picked => {
            const next = { ...rep, picked };
            setReps(old => ({ ...old, [side]: next }));
            void library.saveRepertoire(next);
          }}
          settings={settings}
          change={change}
          progress={progress}
          off={[]}
          memory={memory}
          show={setSheet}
          start={() => {
            const keys = pickedKeys(whole, picks);
            drill(whole.lines.filter(l => keys.has(l.key)));
          }}
          back={toRep}
        />
        {sheet && (
          <LineSheet
            key={sheet.key}
            line={sheet}
            progress={progress[sheet.id]}
            memory={lineMemory(cardsOf(sheet), memory)}
            hammer={() => drill([sheet])}
            learn={() => read(sheet)}
            explore={() => {
              setSheet(null);
              setPath(sheet.steps);
              setScreen('explore');
            }}
            reset={() => {
              forget([{ id: sheet.id, cards: cardsOf(sheet) }]);
              setSheet(null);
            }}
            close={() => setSheet(null)}
          />
        )}
      </>
    );
  }
  if (study && current) {
    const back = () => setScreen('study');
    if (screen === 'learn') return <LearnRoom study={study} learned={learned} learn={learn} back={back} />;
    if (screen === 'hammer') {
      const flip = (list: string[], key: string, on: boolean) => (on ? [...new Set([...list, key])] : list.filter(k => k !== key));
      return (
        <>
        <HammerRoom
          study={study}
          saved={current.picked}
          pick={picked => update({ picked })}
          settings={settings}
          change={change}
          progress={progress}
          off={current.off}
          memory={memory}
          show={setSheet}
          start={hammerPicked}
          back={back}
        />
        {sheet && (
          <LineSheet
            key={sheet.key}
            line={sheet}
            progress={progress[sheet.id]}
            memory={lineMemory(cardsOf(sheet), memory)}
            study={{
              pinned: current.pinned.includes(sheet.key),
              off: current.off.includes(sheet.key),
              pin: on => update({ pinned: flip(current.pinned, sheet.key, on) }),
              turnOff: off => update({ off: flip(current.off, sheet.key, off) }),
              addTo: () => addTo(current.id, 'hammer', { only: sheet.key }),
            }}
            hammer={() => hammer([sheet])}
            learn={() => {
              setSheet(null);
              learn(sheet);
            }}
            reset={() => {
              forget([{ id: sheet.id, cards: cardsOf(sheet) }]);
              setSheet(null);
            }}
            close={() => setSheet(null)}
          />
        )}
        </>
      );
    }
    if (screen === 'study')
      return (
        <Study
          key={current.id}
          study={study}
          side={current.side}
          learned={learned}
          progress={progress}
          unsaved={unsaved}
          enter={setScreen}
          plan={studyPlan}
          review={() => studyPlan && review(studyPlan, study.lines, 'Done with this study')}
          addTo={() => addTo(current.id, 'study')}
          refresh={refresh}
          edit={() => {
            setDraft({ pgn: current.pgn, old: current });
            setScreen('preview');
          }}
          savePgn={() => void saveFile(`${study.title.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}.pgn`, current.pgn, 'application/x-chess-pgn')}
          reset={() => {
            forget(current.index);
            const read = new Set(current.learnKeys);
            setLearned(old => {
              const next = new Set([...old].filter(k => !read.has(k)));
              store.saveLearned([...next]);
              return next;
            });
          }}
          remove={remove}
          back={() => setScreen('home')}
        />
      );
  }
  return (
    <Home
      studies={studies}
      learned={learned}
      progress={progress}
      memory={memory}
      plan={plan}
      reps={reps}
      openRep={openRep}
      addLatest={() => current && addTo(current.id, 'home')}
      spots={troubled.length}
      repsToday={days[today()] ?? 0}
      startToday={() => review(plan, SIDES.flatMap(which => knownIn(reps[which])), 'Done for today')}
      startSpots={startSpots}
      hammerPinned={(id, key) => {
        const saved = studies.find(s => s.id === id);
        const line = saved && parseSaved(saved).lines.find(l => l.key === key);
        if (saved && line) play({ title: 'Hammer', order: 'turn', lines: [line], known: parseSaved(saved).lines });
      }}
      go={setScreen}
      keepGoing={() => {
        if (!current || !study) return;
        if (current.room === 'learn') learn(nextToLearn(study, learned));
        else if (pickedKeys(study, current.picked, current.off).size) hammerPicked();
        else setScreen('hammer');
      }}
      openStudy={openStudy}
      preview={preview}
    />
  );
}
