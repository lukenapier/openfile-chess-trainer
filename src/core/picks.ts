import type { ParsedPgn } from './lines';

/** Which lines to hammer. Until someone chooses, that's the first chapter, not all of a huge study. */
export function pickedKeys(study: ParsedPgn, picked: string[] | null, off: string[] = []): Set<string> {
  const gone = new Set(off);
  if (!picked) return new Set(study.chapters[0]?.drill.map(l => l.key).filter(k => !gone.has(k)));
  const wanted = new Set(picked);
  return new Set(study.lines.filter(l => wanted.has(l.key) && !gone.has(l.key)).map(l => l.key));
}
