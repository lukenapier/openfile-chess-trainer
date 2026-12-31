import { read } from './store';

const HOST = 'https://lichess.org';
const CLIENT = 'openfile-chess-trainer';

export interface Account {
  username: string;
  /** Can read the user's studies and nothing else. */
  token: string;
}

/** A download Lichess turned down. Signing in may help if `signIn` is set. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly signIn: boolean,
  ) {
    super(message);
  }
}

const put = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(`openfile:${key}`);
    else localStorage.setItem(`openfile:${key}`, JSON.stringify(value));
  } catch {
    // Storage is blocked: the sign-in lasts until the app closes.
  }
};

let current = read<Account | null>('lichess', null);
export const account = (): Account | null => current;
const setAccount = (next: Account | null) => {
  current = next;
  put('lichess', next);
};

/** Asks Lichess for something, as the signed-in user if there is one. */
async function ask(path: string, headers: Record<string, string> = {}): Promise<Response> {
  const get = (token?: string) => fetch(HOST + path, { headers: token ? { ...headers, Authorization: `Bearer ${token}` } : headers });
  if (!current) return get();
  const response = await get(current.token);
  if (response.status !== 401) return response;
  // The sign-in ran out or was cancelled on Lichess.
  setAccount(null);
  return get();
}

function checkBusy(response: Response): void {
  if (response.status === 429) throw new Error('Lichess is asking us to slow down. Try again in a minute.');
  if (!response.ok) throw new Error(`Lichess had a problem (error ${response.status}). Try again soon.`);
}

/** Downloads a study. Throws an Error whose message can be shown as it is. */
export async function fetchStudy(id: string): Promise<string> {
  let response: Response;
  try {
    response = await ask(`/api/study/${id}.pgn`);
  } catch {
    throw new Error("Couldn't reach Lichess. Check your connection, or paste the study's PGN instead.");
  }
  if (response.status === 404) throw new Error('Lichess has no study at that link. It may have been deleted.');
  if (response.status === 401) throw new Refused('That study is private. Sign in with Lichess to load it, if you’re one of its members.', true);
  if (response.status === 403)
    throw current
      ? new Refused(`Lichess won't let ${current.username} download that study. Either it's private and you aren't a member, or its owner has turned downloads off.`, false)
      : new Refused('That study can be viewed, but its owner limits who can download it. If you’re one of its members, sign in with Lichess and it should load.', true);
  checkBusy(response);
  return response.text();
}

export interface StudyListing {
  id: string;
  name: string;
}

/** A person's studies, most recently updated first. Private ones are included only for the signed-in user. */
export async function fetchStudiesBy(username: string): Promise<StudyListing[]> {
  let response: Response;
  try {
    response = await ask(`/api/study/by/${encodeURIComponent(username)}`, { Accept: 'application/x-ndjson' });
  } catch {
    throw new Error("Couldn't reach Lichess. Check your connection and try again.");
  }
  if (response.status === 404) throw new Error(`There's no Lichess player called ${username}.`);
  checkBusy(response);
  return (await response.text())
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line) as StudyListing & { updatedAt: number })
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(({ id, name }) => ({ id, name }));
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(48)));

interface Attempt {
  verifier: string;
  state: string;
  redirect: string;
  /** The link they were trying to open. */
  link: string;
}

/**
 * Starts a sign-in and returns the Lichess page to open. The password is only ever typed there.
 * Uses OAuth with PKCE, so no server or secret is needed.
 */
export async function startSignIn(redirect: string, link: string): Promise<string> {
  const attempt: Attempt = { verifier: random(), state: random(), redirect, link };
  put('signing-in', attempt);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(attempt.verifier));
  return `${HOST}/oauth?${new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT,
    redirect_uri: redirect,
    code_challenge_method: 'S256',
    code_challenge: base64url(new Uint8Array(digest)),
    scope: 'study:read',
    state: attempt.state,
  })}`;
}

/** Finishes a sign-in from the address Lichess sent the user back to. Null if it isn't one we started. */
export async function finishSignIn(address: string): Promise<{ link: string; problem: string } | null> {
  const answer = new URLSearchParams(address.split('?')[1]?.split('#')[0]);
  const attempt = read<Attempt | null>('signing-in', null);
  if (!attempt || answer.get('state') !== attempt.state) return null;
  put('signing-in', null);
  const { link } = attempt;
  const code = answer.get('code');
  if (!code) return { link, problem: answer.get('error') === 'access_denied' ? 'You didn’t sign in, so nothing changed.' : 'Lichess couldn’t sign you in. Try again.' };
  try {
    const response = await fetch(`${HOST}/api/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: attempt.verifier,
        redirect_uri: attempt.redirect,
        client_id: CLIENT,
      }),
    });
    if (!response.ok) throw new Error();
    const { access_token: token } = (await response.json()) as { access_token: string };
    const me = await fetch(`${HOST}/api/account`, { headers: { Authorization: `Bearer ${token}` } });
    if (!me.ok) throw new Error();
    setAccount({ token, username: ((await me.json()) as Account).username });
    return { link, problem: '' };
  } catch {
    return { link, problem: 'Signing in didn’t finish. Check your connection and try again.' };
  }
}

/** Forgets the sign-in here, and cancels it on Lichess if it can be reached. */
export function signOut(): void {
  if (current) void fetch(`${HOST}/api/token`, { method: 'DELETE', headers: { Authorization: `Bearer ${current.token}` } }).catch(() => {});
  setAccount(null);
}
