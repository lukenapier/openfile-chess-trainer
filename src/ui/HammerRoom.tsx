import type { Chapter, ParsedPgn } from '../core/lines';
import type { Progress } from '../core/mastery';
import { pickedKeys } from '../core/picks';
import type { Settings } from '../core/store';
import type { ChangeSettings } from './App';
import { ChapterList, ChapterRow } from './chapters';
import { Choice, Feel, Level } from './controls';

interface Props {
  study: ParsedPgn;
  /** Keys ticked last time, or null if nobody has chosen yet. */
  saved: string[] | null;
  pick: (keys: string[]) => void;
  settings: Settings;
  change: ChangeSettings;
  progress: Record<string, Progress>;
  start: () => void;
  back: () => void;
}

export function HammerRoom({ study, saved, pick, settings, change, progress, start, back }: Props) {
  const picked = pickedKeys(study, saved);
  const count = picked.size;
  const set = (keys: string[], on: boolean) => {
    const next = new Set(picked);
    for (const key of keys) on ? next.add(key) : next.delete(key);
    pick([...next]);
  };

  const row = (chapter: Chapter, startOpen: boolean) => {
    const keys = chapter.drill.map(l => l.key);
    const on = keys.filter(k => picked.has(k)).length;
    return (
      <ChapterRow
        key={keys[0]}
        chapter={chapter}
        lines={chapter.drill}
        startOpen={startOpen}
        lead={
          <input
            type="checkbox"
            aria-label={`All of ${chapter.name}`}
            checked={on === keys.length}
            ref={el => {
              if (el) el.indeterminate = on > 0 && on < keys.length;
            }}
            onChange={() => set(keys, on < keys.length)}
          />
        }
        status={`${on} of ${keys.length} picked`}
        line={(line, text) => (
          <label>
            <input
              type="checkbox"
              id={`line-${line.key}`}
              checked={picked.has(line.key)}
              onChange={e => set([line.key], e.target.checked)}
            />
            <span className="moves">{text}</span>
            <Level clean={progress[line.id]?.clean ?? 0} />
          </label>
        )}
      />
    );
  };

  return (
    <main className="room hammer-room">
      <header>
        <button id="back" className="plain" onClick={back}>
          Back to study
        </button>
        <h1>Hammer</h1>
        <div className="picks">
          <p>
            {count} of {study.lines.length} lines picked
          </p>
          <button id="all" className="plain" disabled={count === study.lines.length} onClick={() => pick(study.lines.map(l => l.key))}>
            Select all
          </button>
          <button id="none" className="plain" disabled={!count} onClick={() => pick([])}>
            Clear
          </button>
        </div>
      </header>
      <ChapterList study={study} row={row} />
      <section className="options">
        <h2>Options</h2>
        <Choice
          id="target"
          label="Reps"
          value={settings.target}
          onChange={target => change({ target })}
          options={[
            [0, 'Forever'],
            [10, '10'],
            [25, '25'],
            [100, '100'],
          ]}
        />
        <Choice
          id="from"
          label="Start from"
          value={settings.fromBranch ? 'branch' : 'start'}
          onChange={v => change({ fromBranch: v === 'branch' })}
          options={[
            ['start', 'Move 1'],
            ['branch', 'Where lines branch'],
          ]}
        />
        <Feel settings={settings} change={change} />
      </section>
      <div className="dock">
        <button id="hammer" className="go" disabled={!count} onClick={start}>
          {count ? `Hammer ${count} ${count === 1 ? 'line' : 'lines'}` : 'Pick a line to hammer'}
        </button>
      </div>
    </main>
  );
}
