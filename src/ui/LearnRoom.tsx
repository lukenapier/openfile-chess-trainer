import type { Line, ParsedPgn } from '../core/lines';
import { useState } from 'react';
import { ChapterList, ChapterRow, Search } from './chapters';

/** Lines in reading order: theory, then example games. */
export const readingOrder = (study: ParsedPgn): Line[] =>
  [...study.chapters.filter(c => !c.game), ...study.chapters.filter(c => c.game)].flatMap(c => c.learn);

/** The first line not read yet, or the very first once everything has been. */
export function nextToLearn(study: ParsedPgn, learned: Set<string>): Line {
  const order = readingOrder(study);
  return order.find(l => !learned.has(l.key)) ?? order[0];
}

interface Props {
  study: ParsedPgn;
  learned: Set<string>;
  learn: (line: Line) => void;
  back: () => void;
}

export function LearnRoom({ study, learned, learn, back }: Props) {
  const [search, setSearch] = useState('');
  const next = nextToLearn(study, learned);
  const started = study.chapters.some(c => c.learn.some(l => learned.has(l.key)));
  return (
    <main className="room learn-room">
      <header>
        <button id="back" className="plain" onClick={back}>
          Back to study
        </button>
        <h1>Learn</h1>
        <p>Pick a chapter, or tap a line to start there.</p>
      </header>
      <Search value={search} onChange={setSearch} />
      <ChapterList
        study={study}
        row={(chapter, startOpen) => (
          <ChapterRow
            key={chapter.learn[0].key}
            chapter={chapter}
            lines={chapter.learn}
            startOpen={startOpen}
            search={search}
            status={`${chapter.learn.filter(l => learned.has(l.key)).length} of ${chapter.learn.length} read`}
            line={(line, text) => (
              <button className="pick" onClick={() => learn(line)}>
                <span className="moves">{text}</span>
                <small>{learned.has(line.key) ? 'Read' : 'New'}</small>
              </button>
            )}
          />
        )}
      />
      <div className="dock">
        <button id="start-learn" className="go" onClick={() => learn(next)}>
          {started ? 'Continue' : 'Start'}
          {study.chapters.length > 1 && <small>{next.chapter}</small>}
        </button>
      </div>
    </main>
  );
}
