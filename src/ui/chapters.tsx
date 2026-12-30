import { useMemo, useState, type ReactNode } from 'react';
import { branchPly, moveText, type Chapter, type Line, type ParsedPgn } from '../core/lines';

const plain = (text: string) => text.toLowerCase().replace(/\d+\s*[.…]+/g, ' ').replace(/[+#]/g, '').replace(/\s+/g, ' ').trim();

/** Lines whose chapter name or moves contain the search. */
export function matching(chapter: Chapter, lines: Line[], search: string): Line[] {
  const wanted = plain(search);
  if (!wanted || plain(chapter.name).includes(wanted) || chapter.name.toLowerCase().includes(search.trim().toLowerCase())) return lines;
  return lines.filter(l => ` ${plain([...l.steps, ...l.tail].map(s => s.san).join(' '))}`.includes(` ${wanted}`));
}

export function Search({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      id="search"
      className="field"
      type="search"
      aria-label="Search lines"
      placeholder="Search by name or moves, like Nf6 d4"
      value={value}
      onChange={e => onChange(e.target.value)}
    />
  );
}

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
  search: string;
  lead?: ReactNode;
  status: string;
  line: (line: Line, text: string) => ReactNode;
}) {
  const { chapter, lead, status, line, search } = props;
  const [opened, setOpen] = useState(props.startOpen);
  const lines = useMemo(() => matching(chapter, props.lines, search), [chapter, props.lines, search]);
  const open = opened || !!search.trim();
  const texts = useMemo(
    () => (open ? lines.map(l => moveText({ ...l, steps: [...l.steps, ...l.tail] }, branchPly(l, props.lines))) : []),
    [open, lines, props.lines],
  );
  if (!lines.length) return null;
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
