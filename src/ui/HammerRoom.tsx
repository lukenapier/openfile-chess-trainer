import { useState } from 'react';
import { cardsOf, type Chapter, type Line, type ParsedPgn } from '../core/lines';
import type { Progress } from '../core/mastery';
import { lineMemory, strength, whenDue, type Memory } from '../core/memory';
import { pickedKeys } from '../core/picks';
import type { Settings } from '../core/store';
import type { ChangeSettings } from './App';
import { ChapterList, ChapterRow, Search } from './chapters';
import { Choice, Feel, Level } from './controls';

interface Props {
  study: ParsedPgn;
  /** Keys ticked last time, or null if nobody has chosen yet. */
  saved: string[] | null;
  pick: (keys: string[]) => void;
  off: string[];
  memory: Record<string, Memory>;
  /** Opens a line's details. */
  show: (line: Line) => void;
  settings: Settings;
  change: ChangeSettings;
  progress: Record<string, Progress>;
  start: () => void;
  back: () => void;
}

export function HammerRoom({ study, saved, pick, off, memory, show, settings, change, progress, start, back }: Props) {
  const picked = pickedKeys(study, saved, off);
  const gone = new Set(off);
  const usable = study.lines.filter(l => !gone.has(l.key)).map(l => l.key);
  const [search, setSearch] = useState('');
  const now = Date.now();
  const count = picked.size;
  const set = (keys: string[], on: boolean) => {
    const next = new Set(picked);
    for (const key of keys) on ? next.add(key) : next.delete(key);
    pick([...next]);
  };

  const row = (chapter: Chapter, startOpen: boolean) => {
    const keys = chapter.drill.map(l => l.key).filter(k => !gone.has(k));
    const on = keys.filter(k => picked.has(k)).length;
    return (
      <ChapterRow
        key={chapter.key}
        search={search}
        chapter={chapter}
        lines={chapter.drill}
        startOpen={startOpen}
        lead={
          <input
            type="checkbox"
            aria-label={`All of ${chapter.name}`}
            checked={on === keys.length && on > 0}
            disabled={!keys.length}
            ref={el => {
              if (el) el.indeterminate = on > 0 && on < keys.length;
            }}
            onChange={() => set(keys, on < keys.length)}
          />
        }
        status={`${on} of ${keys.length} picked`}
        line={(line, text) => {
          const known = lineMemory(cardsOf(line), memory);
          return (
          <div className="pair">
          <label className={gone.has(line.key) ? 'off' : undefined}>
            <input
              type="checkbox"
              id={`line-${line.key}`}
              checked={picked.has(line.key)}
              disabled={gone.has(line.key)}
              onChange={e => set([line.key], e.target.checked)}
            />
            <span className="moves">
              {text}
              {known && !gone.has(line.key) && (
                <small>
                  {strength(known, now)}, back {whenDue(known, now)}
                </small>
              )}
            </span>
            <Level clean={progress[line.id]?.clean ?? 0} />
          </label>
          <button className="more" aria-label={`Details for ${text}`} onClick={() => show(line)}>
            ⋯
          </button>
          </div>
          );
        }}
      />
    );
  };

  return (
    <main className="room hammer-room">
      <header>
        <button id="back" className="plain" onClick={back}>
          Back
        </button>
        <h1>Hammer</h1>
        <div className="picks">
          <p>
            {count} of {usable.length} lines picked
          </p>
          <button id="all" className="plain" disabled={count === usable.length} onClick={() => pick(usable)}>
            Select all
          </button>
          <button id="none" className="plain" disabled={!count} onClick={() => pick([])}>
            Clear
          </button>
        </div>
      </header>
      <Search value={search} onChange={setSearch} />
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
          id="order"
          label="Order"
          value={settings.shuffled ? 'shuffle' : 'turn'}
          onChange={v => change({ shuffled: v === 'shuffle' })}
          options={[
            ['turn', 'In turn'],
            ['shuffle', 'Shuffled'],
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
