import { useMemo, useState, type ReactNode } from 'react';
import { branchPly, moveText, type Chapter, type Line, type ParsedPgn } from '../core/lines';

/** Theory first, then complete games in their own group. */
export function ChapterList(props: { study: ParsedPgn; row: (chapter: Chapter, startOpen: boolean) => ReactNode }) {
  const theory = props.study.chapters.filter(c => !c.game);
  const games = props.study.chapters.filter(c => c.game);
  const alone = props.study.chapters.length === 1;
  return (
    <div className="chapters">
      {theory.map(c => props.row(c, alone))}
      {games.length > 0 && theory.length > 0 && <h2>Example games</h2>}
      {games.map(c => props.row(c, alone))}
    </div>
  );
}

/** A chapter that unfolds to its lines. Lines are only built once it's opened. */
export function ChapterRow(props: {
  chapter: Chapter;
  lines: Line[];
  startOpen: boolean;
  lead?: ReactNode;
  status: string;
  line: (line: Line, text: string) => ReactNode;
}) {
  const { chapter, lines, lead, status, line } = props;
  const [open, setOpen] = useState(props.startOpen);
  const texts = useMemo(
    () => (open ? lines.map(l => moveText({ ...l, steps: [...l.steps, ...l.tail] }, branchPly(l, lines))) : []),
    [open, lines],
  );
  return (
    <section className="chapter">
      <div className="head">
        {lead}
        <button className="unfold" aria-expanded={open} onClick={() => setOpen(!open)}>
          <b>{chapter.name}</b>
          <small>{status}</small>
          <i aria-hidden="true" />
        </button>
      </div>
      {open && <ul>{lines.map((l, i) => <li key={l.key}>{line(l, texts[i])}</li>)}</ul>}
    </section>
  );
}
