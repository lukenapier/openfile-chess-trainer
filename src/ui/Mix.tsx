import { useState } from 'react';
import type { Color } from 'chessops/types';
import type { IndexedLine } from '../core/library';
import type { Memory } from '../core/memory';
import { activeLines, type PlannedLine } from '../core/plan';
import { Choice } from './controls';

interface Props {
  /** Repertoires first, then studies. */
  places: { id: string; title: string; side: Color; index: IndexedLine[]; off: string[]; repertoire: boolean }[];
  memory: Record<string, Memory>;
  start: (lines: PlannedLine[]) => void;
  back: () => void;
}

/** Random lines across studies: mixing openings up is harder, and sticks better. */
export function Mix({ places, memory, start, back }: Props) {
  const [out, setOut] = useState(() => new Set(places.some(p => p.repertoire) ? places.filter(p => !p.repertoire).map(p => p.id) : []));
  const [which, setWhich] = useState<'known' | 'all'>('known');
  const lines = activeLines(places.filter(s => !out.has(s.id))).filter(l => (which === 'known' ? l.cards.every(c => memory[c]) : !l.game));
  return (
    <main className="room">
      <header>
        <button id="back" className="plain" onClick={back}>
          Home
        </button>
        <h1>Shuffle</h1>
        <p>Random lines, so you can’t lean on what came before.</p>
      </header>
      <div>
        {places.map(s => (
          <label key={s.id} className="keep">
            <input
              type="checkbox"
              id={`mix-${s.id}`}
              checked={!out.has(s.id)}
              onChange={() => {
                const next = new Set(out);
                if (!next.delete(s.id)) next.add(s.id);
                setOut(next);
              }}
            />
            <b>{s.title}</b>
            <small>{s.repertoire ? '' : s.side === 'white' ? 'White' : 'Black'}</small>
          </label>
        ))}
      </div>
      <Choice
        id="which"
        label="Lines"
        value={which}
        onChange={setWhich}
        options={[
          ['known', 'Ones I’ve met'],
          ['all', 'All theory'],
        ]}
      />
      <div className="dock">
        <button id="start-mix" className="go" disabled={!lines.length} onClick={() => start(lines)}>
          {lines.length ? `Shuffle ${lines.length} ${lines.length === 1 ? 'line' : 'lines'}` : 'No lines to shuffle'}
        </button>
      </div>
    </main>
  );
}
