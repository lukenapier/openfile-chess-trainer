import type { Color } from 'chessops/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { linesFromPgn, withoutRepeats, type Line } from '../core/lines';
import type { Progress } from '../core/mastery';
import { pickedKeys } from '../core/picks';
import { store, type SavedCourse, type Settings } from '../core/store';
import { HammerRoom } from './HammerRoom';
import { Home } from './Home';
import { Learn } from './Learn';
import { LearnRoom, nextToLearn } from './LearnRoom';
import { setVolume } from './sound';
import { Study } from './Study';
import { Trainer } from './Trainer';

export type ChangeSettings = (change: Partial<Settings>) => void;
type Screen = 'home' | 'study' | 'learn' | 'hammer';
/** What's on the board, if anything. It covers the screen it was opened from. */
type Playing = { room: 'learn'; line: Line } | { room: 'hammer'; lines: Line[] };

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [course, setCourse] = useState<SavedCourse | null>(store.course);
  const [settings, setSettings] = useState<Settings>(store.settings);
  const [progress, setProgress] = useState<Record<string, Progress>>(store.progress);
  const [learned, setLearned] = useState(() => new Set(store.learned()));
  const [unsaved, setUnsaved] = useState(false);
  const sessions = useRef(0);
  const study = useMemo(() => (course ? linesFromPgn(course.pgn, course.side) : null), [course]);
  const usable = study?.lines.length ? study : null;

  useEffect(() => {
    setVolume(settings.sound);
    store.saveSettings(settings);
  }, [settings]);
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would call as cleanup.
    scrollTo(0, 0);
  }, [screen, playing]);

  const change: ChangeSettings = next => setSettings(old => ({ ...old, ...next }));
  const open = (pgn: string, side: Color) => {
    const next = { pgn, side };
    setCourse(next);
    setUnsaved(!store.saveCourse(next));
    change({ picked: null });
    setScreen('study');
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
    change({ room: 'learn' });
    setPlaying({ room: 'learn', line });
  };
  const hammer = (lines: Line[]) => {
    if (!lines.length) return;
    sessions.current++;
    change({ room: 'hammer' });
    // Chapters overlap, so drop lines that would only repeat another one's moves.
    setPlaying({ room: 'hammer', lines: withoutRepeats(lines) });
  };
  const hammerPicked = () => {
    if (!usable) return;
    const keys = pickedKeys(usable, settings.picked);
    hammer(usable.lines.filter(l => keys.has(l.key)));
  };

  if (usable && course && playing?.room === 'learn')
    return (
      <Learn
        study={usable}
        line={playing.line}
        go={learn}
        side={course.side}
        settings={settings}
        change={change}
        learned={learned}
        markLearned={markLearned}
        hammer={hammer}
        exit={() => setPlaying(null)}
      />
    );
  if (usable && course && playing?.room === 'hammer')
    return (
      <Trainer
        key={sessions.current}
        lines={playing.lines}
        course={usable.lines}
        side={course.side}
        settings={settings}
        change={change}
        progress={progress}
        record={record}
        exit={() => setPlaying(null)}
      />
    );
  if (usable && course && screen !== 'home') {
    const back = () => setScreen('study');
    if (screen === 'learn') return <LearnRoom study={usable} learned={learned} learn={learn} back={back} />;
    if (screen === 'hammer')
      return (
        <HammerRoom study={usable} settings={settings} change={change} progress={progress} start={hammerPicked} back={back} />
      );
    return (
      <Study
        study={usable}
        side={course.side}
        learned={learned}
        progress={progress}
        unsaved={unsaved}
        enter={setScreen}
        back={() => setScreen('home')}
      />
    );
  }
  return (
    <Home
      study={usable}
      room={settings.room}
      keepGoing={() => {
        if (settings.room === 'learn' && usable) learn(nextToLearn(usable, learned));
        else if (usable && pickedKeys(usable, settings.picked).size) hammerPicked();
        else setScreen('hammer');
      }}
      openStudy={() => setScreen('study')}
      open={open}
    />
  );
}
