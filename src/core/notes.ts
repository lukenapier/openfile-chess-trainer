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
