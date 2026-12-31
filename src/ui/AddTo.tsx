import type { Color } from 'chessops/types';
import { useMemo, useState } from 'react';
import { parseSaved, type SavedStudy } from '../core/library';
import { keepChapters, linesFromPgn, moveText, type Chapter } from '../core/lines';
import { addLines, isEmpty, type Merge, type Repertoire } from '../core/repertoire';
import { Choose } from './Choose';
import { Choice } from './controls';

const lines = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;

interface Props {
  study: SavedStudy;
  /** Just this line, instead of picking chapters. */
  only?: string;
  /** The repertoire this was opened from, if any. */
  side?: Color;
  reps: Record<Color, Repertoire>;
  motion: boolean;
  add: (merge: Merge) => void;
  back: () => void;
}

/** Choose what to take from a study, settle any clashes, and add it to a repertoire. */
export function AddTo({ study: saved, only, side: wanted, reps, motion, add, back }: Props) {
  const [side, setSide] = useState<Color>(wanted ?? saved.side);
  const study = useMemo(
    () => (side === saved.side ? parseSaved(saved) : keepChapters(linesFromPgn(saved.pgn, side), saved.skipped)),
    [saved, side],
  );
  const theory = study.chapters.filter(c => !c.game);
  const games = study.chapters.filter(c => c.game);
  const [out, setOut] = useState(() => new Set((theory.length ? games : []).map(c => c.key)));
  /** Clashes looked at so far, and which of them go to the new move. */
  const [settled, setSettled] = useState<Record<string, boolean>>({});
  const [choosing, setChoosing] = useState(false);
  const rep = reps[side];

  const merge = useMemo(() => {
    const off = new Set(side === saved.side ? saved.off : []);
    const chosen = only
      ? study.lines.filter(l => l.key === only)
      : study.chapters.filter(c => !out.has(c.key)).flatMap(c => c.drill.filter(l => !off.has(l.key)));
    return addLines(rep, chosen, saved.title, new Set(Object.keys(settled).filter(k => settled[k])));
  }, [study, out, settled, rep, only]);
  const waiting = merge.clashes.filter(c => settled[c.key] === undefined);
  const name = side === 'white' ? 'White' : 'Black';

  if (choosing && waiting.length)
    return (
      <Choose
        title="Which do you play?"
        side={side}
        items={waiting}
        label={(item, step) => (step.uci === item.main ? 'Yours now' : 'New')}
        pick={(item, uci) => setSettled(old => ({ ...old, [item.key]: uci !== item.main }))}
        stop="Keep all mine"
        motion={motion}
        back={() => {
          setSettled(old => ({ ...Object.fromEntries(waiting.map(c => [c.key, false])), ...old }));
          setChoosing(false);
        }}
      />
    );

  const set = (chapters: Chapter[], on: boolean) => {
    const next = new Set(out);
    for (const c of chapters) on ? next.delete(c.key) : next.add(c.key);
    setOut(next);
  };
  const group = (title: string, id: string, chapters: Chapter[]) => {
    const all = chapters.every(c => !out.has(c.key));
    return (
      chapters.length > 0 && (
        <section className="group">
          <div className="picks">
            <h2>{title}</h2>
            <button id={id} className="plain" onClick={() => set(chapters, !all)}>
              {all ? 'Clear' : 'Select all'}
            </button>
          </div>
          {chapters.map(c => (
            <label key={c.key} className="keep">
              <input type="checkbox" id={`take-${c.key}`} checked={!out.has(c.key)} onChange={e => set([c], e.target.checked)} />
              <b>{c.name}</b>
              <small>{lines(c.drill.length)}</small>
            </label>
          ))}
        </section>
      )
    );
  };
  const line = only ? study.lines.find(l => l.key === only) : undefined;
  const swapped = merge.clashes.filter(c => settled[c.key]).length;
  const nothing = !merge.added && !swapped && !merge.clashes.length;

  return (
    <main className="room preview">
      <header>
        <button id="back" className="plain" onClick={back}>
          Cancel
        </button>
        <h1>Add to repertoire</h1>
        <p>{saved.title}</p>
      </header>
      {line ? (
        <p className="moves whole">{moveText(line)}</p>
      ) : (
        <Choice
          id="side"
          label="Which repertoire?"
          value={side}
          onChange={next => {
            setSide(next);
            setSettled({});
          }}
          options={[
            ['white', 'White'],
            ['black', 'Black'],
          ]}
        />
      )}
      {!only && (
        <div className="groups">
          {group(games.length ? 'Theory' : 'Chapters', 'all-theory', theory)}
          {group('Example games', 'all-games', games)}
        </div>
      )}
      <section className="sum" role="status">
        <h2>What changes</h2>
        <ul>
          <li>
            <b>{merge.added}</b> new {merge.added === 1 ? 'line' : 'lines'} to learn
          </li>
          {merge.already > 0 && !isEmpty(rep) && (
            <li>
              <b>{merge.already}</b> already in your repertoire
            </li>
          )}
          {merge.choices > 0 && (
            <li>
              <b>{merge.choices}</b> {merge.choices === 1 ? 'place' : 'places'} where this study gives you more than one move. The first is used and the
              rest are kept as alternates.
            </li>
          )}
          {merge.clashes.length > 0 && (
            <li>
              <b>{merge.clashes.length}</b> {merge.clashes.length === 1 ? 'clash' : 'clashes'} with moves you already play
              {waiting.length === 0 && `. ${swapped ? `${swapped} switched to the new move` : 'Yours kept'}, the others saved as alternates`}
            </li>
          )}
          {merge.loose > 0 && (
            <li>
              <b>{merge.loose}</b> can’t be added, because they start from a position your repertoire doesn’t reach
            </li>
          )}
        </ul>
        {merge.clashes.length > 0 && waiting.length === 0 && (
          <button id="again" className="plain" onClick={() => {
            setSettled({});
            setChoosing(true);
          }}>
            Go through the clashes again
          </button>
        )}
      </section>
      <div className="dock">
        {waiting.length > 0 ? (
          <button id="settle" className="go" onClick={() => setChoosing(true)}>
            Settle {waiting.length} {waiting.length === 1 ? 'clash' : 'clashes'}
            <small>
              {merge.added} new {merge.added === 1 ? 'line' : 'lines'}
              {merge.already > 0 && `, ${merge.already} you already have`}
            </small>
          </button>
        ) : (
          <button id="add-rep" className="go" disabled={nothing} onClick={() => add(merge)}>
            {nothing ? 'Nothing new to add' : `Add to ${name}`}
            {!nothing && (
              <small>
                {merge.added} new {merge.added === 1 ? 'line' : 'lines'}
                {merge.already > 0 && !isEmpty(rep) && `, ${merge.already} you already have`}
              </small>
            )}
          </button>
        )}
      </div>
    </main>
  );
}
