/** The study part of a study or chapter link, if the whole text is one. */
export const studyId = (text: string): string | undefined =>
  /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/(\w{8})(?:[/?#.]\S*)?$/.exec(text.trim())?.[1];

/** A study link anywhere in some text, such as a title and link shared from another app. */
export const findStudyId = (text: string): string | undefined => /lichess\.org\/study\/(\w{8})(?!\w)/.exec(text)?.[1];
