import { fetchStudy } from './notes';

declare const __STARTER_PGN__: string;

/** The study new users are offered first. It's downloaded from Lichess, not shipped with the app. */
export const STARTER = { id: 'LLGCk9Bp', name: 'The Ponziani Guide', author: 'fuxia', side: 'white' } as const;

export const loadStarter = async (): Promise<string> => __STARTER_PGN__ || fetchStudy(STARTER.id);
