import type { Color } from 'chessops/types';
import { useMemo } from 'react';
import { branchPly, moveText, type ParsedPgn } from '../core/lines';
import type { Progress } from '../core/mastery';
import type { Settings } from '../core/store';
import { pickedLines, type ChangeSettings } from './App';
import { Choice, Feel, Level } from './controls';

interface Props {
  parsed: ParsedPgn;
  side: Color;
  settings: Settings;
  change: ChangeSettings;
  progress: Record<string, Progress>;
  unsaved: boolean;
  start: () => void;
  back: () => void;
}

export function Course({ parsed, side, settings, change, progress, unsaved, start, back }: Props) {
  const { lines, problems, title } = parsed;
  const picked = pickedLines(lines, settings.selected);
  const pickedIds = new Set(picked.map(l => l.id));
  const all = picked.length === lines.length;
  const texts = useMemo(
    () => lines.map(line => ({ line, text: moveText(line, branchPly(line, lines)) })),
    [lines],
  );
  const chapters = new Set(lines.map(l => l.chapter)).size;

  const toggle = (id: string) => {
    // From "everything", tapping a line means "just this one".
    const next = all ? [id] : pickedIds.has(id) ? picked.filter(l => l.id !== id).map(l => l.id) : [...pickedIds, id];
    change({ selected: next });
  };

  return (
    <main className="course">
      <header>
        <button id="back" className="plain" onClick={back}>
          Back
        </button>
        <h1>{title}</h1>
        <p>
          {lines.length} {lines.length === 1 ? 'line' : 'lines'} · playing {side === 'white' ? 'White' : 'Black'}
        </p>
        {unsaved && <p className="warn">This study is too big to remember here, so it will be gone after you close the app.</p>}
        {problems.length > 0 && (
          <details>
            <summary>
              {problems.length} {problems.length === 1 ? 'part was' : 'parts were'} skipped
            </summary>
            <ul>
              {problems.slice(0, 20).map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </details>
        )}
      </header>

      <section className="lines">
        <div className="head">
          <h2>Lines</h2>
          <button id="all" className="plain" disabled={all} onClick={() => change({ selected: [] })}>
            Select all
          </button>
        </div>
        <ul>
          {texts.map(({ line, text }) => (
            <li key={line.id}>
              <label>
                <input
                  type="checkbox"
                  id={`line-${line.id}`}
                  checked={!all && pickedIds.has(line.id)}
                  onChange={() => toggle(line.id)}
                />
                <span className="moves">
                  {chapters > 1 && <em>{line.chapter}</em>}
                  {text}
                </span>
                <Level clean={progress[line.id]?.clean ?? 0} />
              </label>
            </li>
          ))}
        </ul>
      </section>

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
        <button id="hammer" className="go" onClick={start}>
          Hammer {all ? (lines.length === 1 ? 'this line' : `all ${lines.length} lines`) : `${picked.length} ${picked.length === 1 ? 'line' : 'lines'}`}
        </button>
      </div>
    </main>
  );
}
