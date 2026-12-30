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
import { linesFromPgn, withoutRepeats, type Line } from '../core/lines';
import type { Progress } from '../core/mastery';
import { remember, unscheduled, type Memory, type Outcome } from '../core/memory';
import { fetchStudy, findStudyId, studyId } from '../core/notes';
import { pickedKeys } from '../core/picks';
import { activeLines, interleave, planToday, type PlannedLine } from '../core/plan';
import { missedSpot, solvedSpot, spotLines, type Spots } from '../core/spots';
import { store, type Settings } from '../core/store';
import { Find } from './Find';
import { HammerRoom } from './HammerRoom';
import { Home } from './Home';
import { Learn } from './Learn';
import { LearnRoom, nextToLearn } from './LearnRoom';
import { LineSheet } from './LineSheet';
import { Mix } from './Mix';
import { installPieces } from './pieces';
import { onShared, saveFile, setBarIcons } from './platform';
import { Preview } from './Preview';
import { SettingsPage } from './SettingsPage';
import { setVolume } from './sound';
import { Study } from './Study';
import { Trainer } from './Trainer';

export type ChangeSettings = (change: Partial<Settings>) => void;
type Screen = 'home' | 'preview' | 'study' | 'learn' | 'hammer' | 'find' | 'mix' | 'settings';
/** What's on the board, if anything. It covers the screen it was opened from. */
type Playing = { room: 'learn'; line: Line } | { room: 'hammer'; title: string; lines: Line[]; known: Line[]; order: HammerOptions['order'] };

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
  const [memory, setMemory] = useState<Record<string, Memory>>(() => {
    const known = store.memory();
    const now = Date.now();
    for (const [id, p] of Object.entries(store.progress())) if (p.reps && !known[id]) known[id] = unscheduled(now);
    return known;
  });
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
  useEffect(() => {
    const learning = playing ? playing.room === 'learn' : screen === 'learn';
    const onCoral = !playing && screen === 'home';
    setBarIcons(onCoral || settings.look === 'light' || (learning && settings.look !== 'dark'));
  }, [playing, screen, settings.look]);
  useEffect(() => installPieces(settings.pieces), [settings.pieces]);
  useEffect(() => void store.saveProgress(progress), [progress]);
  useEffect(() => void store.saveMemory(memory), [memory]);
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
    void keep(makeStudy(draft.pgn, side, skipped, kept), draft.old?.id);
    // Ask the browser not to clear studies when space runs low.
    void navigator.storage?.persist?.().catch(() => false);
    setDraft(null);
    setScreen('study');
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

  const record = (line: Line, outcome: Outcome) => {
    const { id } = line;
    setDays(old => ({ ...old, [today()]: (old[today()] ?? 0) + 1 }));
    // A trouble spot is one move, not a rep of its line.
    if (id.includes(':')) {
      if (outcome === 'recalled') setSpots(old => solvedSpot(old, id));
      return;
    }
    const clean = outcome !== 'missed';
    setProgress(old => {
      const was = old[id] ?? { reps: 0, clean: 0 };
      return { ...old, [id]: { reps: was.reps + 1, clean: was.clean + (clean ? 1 : 0) } };
    });
    setMemory(old => ({ ...old, [id]: remember(old[id], outcome, Date.now()) }));
    if (outcome === 'recalled')
      setSpots(old => Object.keys(old).filter(k => k.startsWith(`${id}:`)).reduce(solvedSpot, old));
  };
  const forget = (ids: string[]) => {
    const gone = new Set(ids);
    const without = <T,>(old: Record<string, T>) =>
      Object.fromEntries(Object.entries(old).filter(([k]) => !gone.has(k.split(':')[0])));
    setProgress(without);
    setMemory(without);
    setSpots(without);
  };
  const markLearned = (key: string) =>
    setLearned(old => {
      if (old.has(key)) return old;
      const next = new Set(old).add(key);
      store.saveLearned([...next]);
      return next;
    });
  const learn = (line: Line) => {
    update({ room: 'learn', lastOpened: Date.now() });
    setPlaying({ room: 'learn', line });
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

  // Everything below can draw on several studies at once.
  const all = studies ?? [];
  const plan = useMemo(() => planToday(all, memory, learned, settings.newPerDay, Date.now()), [studies, memory, learned, settings.newPerDay]);
  const find = (planned: PlannedLine[]) => {
    const parsed = new Map(all.filter(s => planned.some(l => l.studyId === s.id)).map(s => [s.id, parseSaved(s).lines]));
    return {
      lines: planned.flatMap(l => parsed.get(l.studyId)?.find(line => line.key === l.key) ?? []),
      known: [...parsed.values()].flat(),
    };
  };
  const startToday = () =>
    play({ title: 'Done for today', order: 'recall', ...find(interleave(plan.fading, plan.fresh)) });
  const spotIds = new Set(Object.keys(spots).map(k => k.split(':')[0]));
  const troubled = activeLines(all).filter(l => spotIds.has(l.id));
  const startSpots = () => {
    const { lines, known } = find(troubled);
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
        onMiss={spot => setSpots(old => missedSpot(old, spot))}
        exit={() => setPlaying(null)}
      />
    );
  const home = () => {
    setShared('');
    setScreen('home');
  };
  if (screen === 'find') return <Find key={shared} shared={shared} preview={preview} back={home} />;
  if (screen === 'mix')
    return (
      <Mix studies={studies} memory={memory} back={home} start={lines => play({ title: 'Shuffle', order: 'shuffle', ...find(lines) })} />
    );
  if (screen === 'settings')
    return (
      <SettingsPage
        settings={settings}
        change={change}
        save={() => saveFile(`openfile-backup-${today()}.json`, writeBackup(studies), 'application/json')}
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
          setScreen(draft.old ? 'study' : 'home');
          setDraft(null);
        }}
      />
    );
  if (study && current) {
    if (playing?.room === 'learn')
      return (
        <Learn
          study={study}
          line={playing.line}
          go={learn}
          side={current.side}
          settings={settings}
          learned={learned}
          markLearned={markLearned}
          hammer={hammer}
          exit={() => setPlaying(null)}
        />
      );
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
            memory={memory[sheet.id]}
            pinned={current.pinned.includes(sheet.key)}
            off={current.off.includes(sheet.key)}
            hammer={() => hammer([sheet])}
            learn={() => {
              setSheet(null);
              learn(sheet);
            }}
            pin={on => update({ pinned: flip(current.pinned, sheet.key, on) })}
            turnOff={off => update({ off: flip(current.off, sheet.key, off) })}
            reset={() => {
              forget([sheet.id]);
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
          refresh={refresh}
          edit={() => {
            setDraft({ pgn: current.pgn, old: current });
            setScreen('preview');
          }}
          savePgn={() => void saveFile(`${study.title.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}.pgn`, current.pgn, 'application/x-chess-pgn')}
          reset={() => {
            forget(current.index.map(l => l.id));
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
      spots={troubled.length ? Object.keys(spots).filter(k => troubled.some(l => l.id === k.split(':')[0])).length : 0}
      repsToday={days[today()] ?? 0}
      startToday={startToday}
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
