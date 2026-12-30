import type { Color } from 'chessops/types';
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
import { fetchStudy, studyId } from '../core/notes';
import { pickedKeys } from '../core/picks';
import { store, type Settings } from '../core/store';
import { HammerRoom } from './HammerRoom';
import { Home } from './Home';
import { Learn } from './Learn';
import { LearnRoom, nextToLearn } from './LearnRoom';
import { Preview } from './Preview';
import { setVolume } from './sound';
import { Study } from './Study';
import { Trainer } from './Trainer';

export type ChangeSettings = (change: Partial<Settings>) => void;
type Screen = 'home' | 'preview' | 'study' | 'learn' | 'hammer';
/** What's on the board, if anything. It covers the screen it was opened from. */
type Playing = { room: 'learn'; line: Line } | { room: 'hammer'; lines: Line[] };

export function App() {
  const [studies, setStudies] = useState<SavedStudy[] | null>(null);
  const [currentId, setCurrentId] = useState('');
  const [screen, setScreen] = useState<Screen>('home');
  const [playing, setPlaying] = useState<Playing | null>(null);
  /** The study being looked over before it's added, or `old` when changing one already here. */
  const [draft, setDraft] = useState<{ pgn: string; old?: SavedStudy } | null>(null);
  const [settings, setSettings] = useState<Settings>(store.settings);
  const [progress, setProgress] = useState<Record<string, Progress>>(store.progress);
  const [learned, setLearned] = useState(() => new Set(store.learned()));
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
  }, [settings]);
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

  const record = (id: string, clean: boolean) =>
    setProgress(old => {
      const was = old[id] ?? { reps: 0, clean: 0 };
      const next = { ...old, [id]: { reps: was.reps + 1, clean: was.clean + (clean ? 1 : 0) } };
      store.saveProgress(next);
      return next;
    });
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
  const hammer = (lines: Line[]) => {
    if (!lines.length) return;
    sessions.current++;
    update({ room: 'hammer', lastOpened: Date.now() });
    // Chapters overlap, so drop lines that would only repeat another one's moves.
    setPlaying({ room: 'hammer', lines: withoutRepeats(lines) });
  };
  const hammerPicked = () => {
    if (!study || !current) return;
    const keys = pickedKeys(study, current.picked);
    hammer(study.lines.filter(l => keys.has(l.key)));
  };

  // Storage answers within a frame or two; don't flash an empty library meanwhile.
  if (!studies) return null;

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
    if (playing?.room === 'hammer')
      return (
        <Trainer
          key={sessions.current}
          lines={playing.lines}
          course={study.lines}
          side={current.side}
          settings={settings}
          change={change}
          progress={progress}
          record={record}
          exit={() => setPlaying(null)}
        />
      );
    const back = () => setScreen('study');
    if (screen === 'learn') return <LearnRoom study={study} learned={learned} learn={learn} back={back} />;
    if (screen === 'hammer')
      return (
        <HammerRoom
          study={study}
          saved={current.picked}
          pick={picked => update({ picked })}
          settings={settings}
          change={change}
          progress={progress}
          start={hammerPicked}
          back={back}
        />
      );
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
      keepGoing={() => {
        if (!current || !study) return;
        if (current.room === 'learn') learn(nextToLearn(study, learned));
        else if (pickedKeys(study, current.picked).size) hammerPicked();
        else setScreen('hammer');
      }}
      openStudy={openStudy}
      preview={preview}
    />
  );
}
