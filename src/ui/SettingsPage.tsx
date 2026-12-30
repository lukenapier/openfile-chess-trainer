import { createElement, useState } from 'react';
import { readBackup, type Backup } from '../core/backup';
import type { Settings } from '../core/store';
import type { ChangeSettings } from './App';
import { Choice, Feel, Toggle } from './controls';
import { canSaveFiles, isApp } from './platform';

interface Props {
  settings: Settings;
  change: ChangeSettings;
  save: () => Promise<void>;
  restore: (backup: Backup) => Promise<void>;
  back: () => void;
}

export function SettingsPage({ settings, change, save, restore, back }: Props) {
  const [found, setFound] = useState<Backup | null>(null);
  const [message, setMessage] = useState('');
  const attempt = async (work: () => Promise<void>) => {
    setMessage('');
    try {
      await work();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    }
  };
  return (
    <main className="room settings">
      <header>
        <button id="back" className="plain" onClick={back}>
          Home
        </button>
        <h1>Settings</h1>
      </header>

      <section>
        <h2>Memory</h2>
        <Choice
          id="new-per-day"
          label="New lines a day"
          value={settings.newPerDay}
          onChange={newPerDay => change({ newPerDay })}
          options={[
            [0, 'None'],
            [3, '3'],
            [5, '5'],
            [10, '10'],
          ]}
        />
        <p>Every new line comes back several times in its first weeks, so a few a day adds up quickly.</p>
      </section>

      <section>
        <h2>Look</h2>
        <Choice
          id="look"
          label="Colours"
          value={settings.look}
          onChange={look => change({ look })}
          options={[
            ['mixed', 'Mixed'],
            ['light', 'Light'],
            ['dark', 'Dark'],
          ]}
        />
        <Choice
          id="board"
          label="Board"
          value={settings.board}
          onChange={board => change({ board })}
          options={[
            ['green', 'Green'],
            ['wood', 'Wood'],
            ['blue', 'Blue'],
            ['plum', 'Plum'],
            ['grey', 'Grey'],
          ]}
        />
        <Choice
          id="pieces"
          label="Pieces"
          value={settings.pieces}
          onChange={pieces => change({ pieces })}
          options={[
            ['forest', 'Forest'],
            ['ember', 'Ember'],
            ['contrast', 'Contrast'],
            ['classic', 'Classic'],
          ]}
        />
        {/* The same element and classes the board uses, so the sample always matches it. */}
        <div className="cg-wrap sample" aria-hidden="true">
          {(['rook', 'knight', 'bishop', 'queen', 'king', 'pawn'] as const).map((role, i) => (
            <span key={role}>{createElement('piece', { class: `${role} ${i % 2 ? 'black' : 'white'}` })}</span>
          ))}
        </div>
        <Choice
          id="text-size"
          label="Text size"
          value={settings.textSize}
          onChange={textSize => change({ textSize })}
          options={[
            [1, 'Normal'],
            [1.15, 'Large'],
            [1.3, 'Larger'],
          ]}
        />
      </section>

      <section>
        <h2>Training</h2>
        <Feel settings={settings} change={change} />
        <Toggle id="typed" label="Type moves with a keyboard" on={settings.typedMoves} onChange={typedMoves => change({ typedMoves })} />
      </section>

      <section>
        <h2>Backup</h2>
        <p>One file with all your studies, progress and settings. Use it to move between your browser and phone.</p>
        {canSaveFiles ? (
          <button id="save-backup" className="second" onClick={() => void attempt(save)}>
            Save a backup
          </button>
        ) : (
          <p>This preview page can’t save files. The full app can.</p>
        )}
        <div className="paste">
          <label className="file">
            Restore from a backup
            <input
              id="restore-file"
              type="file"
              accept={isApp ? undefined : '.json,application/json'}
              onChange={e => {
                const file = e.target.files?.[0];
                setFound(null);
                if (file) void attempt(async () => setFound(readBackup(await file.text())));
              }}
            />
          </label>
        </div>
        {found && (
          <>
            <p>
              This backup has {found.studies.length} {found.studies.length === 1 ? 'study' : 'studies'} and{' '}
              {Object.values(found.progress).reduce((sum, p) => sum + p.reps, 0)} reps. Restoring replaces everything in the app now.
            </p>
            <button id="restore-yes" className="go" onClick={() => void attempt(() => restore(found))}>
              Replace everything
            </button>
          </>
        )}
        <p className="status" role="status">
          {message}
        </p>
      </section>

      <section>
        <h2>About</h2>
        <p>
          Openfile is free and open source under the GPL-3.0.{' '}
          <a href="https://github.com/lukenapier/openfile-chess-trainer" target="_blank" rel="noreferrer">
            Source code
          </a>
          . Board by Chessground, rules by chessops, scheduling by ts-fsrs. Classic pieces by Colin M.L. Burnett. Studies belong to their
          authors on Lichess. Openfile isn’t affiliated with Lichess.
        </p>
      </section>
    </main>
  );
}
