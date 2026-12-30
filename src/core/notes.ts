const PIECES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };

/** Turns a note into something a voice can read: "Bxc6+" becomes "bishop takes c6 check". */
export function spoken(note: string): string {
  return note
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\bO-O-O\b/g, 'castles queenside')
    .replace(/\bO-O\b/g, 'castles')
    .replace(
      /\b([KQRBN])([a-h]?[1-8]?)(x?)([a-h][1-8])([+#]?)/g,
      (_, piece: string, from: string, takes: string, to: string, end: string) =>
        [PIECES[piece], from, takes && 'takes', to, end === '+' ? 'check' : end === '#' ? 'mate' : '']
          .filter(Boolean)
          .join(' '),
    )
    .replace(/\b([a-h])x([a-h][1-8])/g, '$1 takes $2')
    .replace(/(\d)\.{3}|(\d)…/g, '$1$2 ')
    .replace(/[→➡*[\]☰]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The study part of a study or chapter link, if the whole text is one. */
export const studyId = (text: string): string | undefined =>
  /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/(\w{8})(?:[/?#.]\S*)?$/.exec(text.trim())?.[1];

/** Downloads a public study. Throws an Error whose message can be shown as it is. */
export async function fetchStudy(id: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`https://lichess.org/api/study/${id}.pgn`);
  } catch {
    throw new Error("Couldn't reach Lichess. Check your connection, or paste the study's PGN instead.");
  }
  if (response.status === 404) throw new Error("Lichess has no study at that link. It may have been deleted.");
  if (response.status === 401 || response.status === 403) throw new Error('That study is private, so it can’t be loaded.');
  if (response.status === 429) throw new Error('Lichess is asking us to slow down. Try again in a minute.');
  if (!response.ok) throw new Error(`Lichess had a problem (error ${response.status}). Try again soon.`);
  return response.text();
}
