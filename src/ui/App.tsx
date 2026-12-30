import type { Color } from 'chessops/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { linesFromPgn, type Line } from '../core/lines';
import type { Progress } from '../core/mastery';
import { store, type SavedCourse, type Settings } from '../core/store';
import { Course } from './Course';
import { Home } from './Home';
import { setVolume } from './sound';
import { Trainer } from './Trainer';

export type ChangeSettings = (change: Partial<Settings>) => void;

/** Lines chosen last time, or every line if none of them exist any more. */
export function pickedLines(lines: Line[], selected: string[]): Line[] {
  const picked = lines.filter(line => selected.includes(line.id));
  return picked.length ? picked : lines;
}

export function App() {
  const [screen, setScreen] = useState<'home' | 'course' | 'train'>('home');
  const [course, setCourse] = useState<SavedCourse | null>(store.course);
  const [settings, setSettings] = useState<Settings>(store.settings);
  const [progress, setProgress] = useState<Record<string, Progress>>(store.progress);
  const [unsaved, setUnsaved] = useState(false);
  const cameFrom = useRef<'home' | 'course'>('home');
  const parsed = useMemo(() => (course ? linesFromPgn(course.pgn, course.side) : null), [course]);

  useEffect(() => {
    setVolume(settings.sound);
    store.saveSettings(settings);
  }, [settings]);
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would call as cleanup.
    scrollTo(0, 0);
  }, [screen]);

  const change: ChangeSettings = next => setSettings(old => ({ ...old, ...next }));
  const open = (pgn: string, side: Color) => {
    const next = { pgn, side };
    setCourse(next);
    setUnsaved(!store.saveCourse(next));
    change({ selected: [] });
    setScreen('course');
  };
  const train = (from: 'home' | 'course') => {
    cameFrom.current = from;
    setScreen('train');
  };
  const record = (id: string, clean: boolean) =>
    setProgress(old => {
      const was = old[id] ?? { reps: 0, clean: 0 };
      const next = { ...old, [id]: { reps: was.reps + 1, clean: was.clean + (clean ? 1 : 0) } };
      store.saveProgress(next);
      return next;
    });

  if (screen === 'train' && course && parsed?.lines.length)
    return (
      <Trainer
        lines={pickedLines(parsed.lines, settings.selected)}
        course={parsed.lines}
        side={course.side}
        settings={settings}
        change={change}
        progress={progress}
        record={record}
        exit={() => setScreen(cameFrom.current)}
      />
    );
  if (screen === 'course' && course && parsed)
    return (
      <Course
        parsed={parsed}
        side={course.side}
        settings={settings}
        change={change}
        progress={progress}
        unsaved={unsaved}
        start={() => train('course')}
        back={() => setScreen('home')}
      />
    );
  return (
    <Home
      saved={
        course && parsed?.lines.length
          ? {
              title: parsed.title,
              picked: pickedLines(parsed.lines, settings.selected).length,
              reps: parsed.lines.reduce((sum, l) => sum + (progress[l.id]?.reps ?? 0), 0),
            }
          : null
      }
      keepGoing={() => train('home')}
      openSaved={() => setScreen('course')}
      open={open}
    />
  );
}
