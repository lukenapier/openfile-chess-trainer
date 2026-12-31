import { createHash } from 'node:crypto';
import { beforeEach, expect, it, vi } from 'vitest';

type Api = typeof import('../src/core/lichess');
let api: Api;
let asked: { url: string; auth?: string; body?: string; method?: string }[];
/** What Lichess answers, by path, given the token that was sent. */
let answers: Record<string, (token?: string) => [number, string?]>;
const start = async () => {
  vi.resetModules();
  api = await import('../src/core/lichess');
};

beforeEach(async () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  asked = [];
  answers = {};
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const auth = (init.headers as Record<string, string> | undefined)?.Authorization;
    asked.push({ url, auth, method: init.method, body: init.body?.toString() });
    const [status, text = ''] = answers[new URL(url).pathname]?.(auth?.slice(7)) ?? [404];
    return new Response(status === 204 ? null : text, { status });
  });
  await start();
});

const signIn = async () => {
  answers['/api/token'] = () => [200, JSON.stringify({ access_token: 'lio_x' })];
  answers['/api/account'] = t => (t === 'lio_x' ? [200, JSON.stringify({ username: 'Pat' })] : [401]);
  const page = new URL(await api.startSignIn('https://app.example/', 'https://lichess.org/study/abcdEFGH'));
  return { page, done: await api.finishSignIn(`https://app.example/?code=c1&state=${page.searchParams.get('state')}`) };
};

it('signs in with a matching challenge, asking only to read studies', async () => {
  const { page, done } = await signIn();
  expect(page.origin + page.pathname).toBe('https://lichess.org/oauth');
  expect(page.searchParams.get('scope')).toBe('study:read');
  const sent = new URLSearchParams(asked[0].body);
  expect(createHash('sha256').update(sent.get('code_verifier')!).digest('base64url')).toBe(page.searchParams.get('code_challenge'));
  expect(sent.get('redirect_uri')).toBe('https://app.example/');
  expect(done).toEqual({ link: 'https://lichess.org/study/abcdEFGH', problem: '' });
  await start();
  expect(api.account()?.username).toBe('Pat');
});
it('ignores answers to a sign-in it did not start, and handles a refusal', async () => {
  const page = new URL(await api.startSignIn('https://app.example/', ''));
  expect(await api.finishSignIn('https://app.example/?code=c1&state=other')).toBeNull();
  const said = await api.finishSignIn(`https://app.example/?error=access_denied&state=${page.searchParams.get('state')}`);
  expect(said?.problem).toMatch(/didn’t sign in/);
  expect(asked).toEqual([]);
  expect(api.account()).toBeNull();
});
it('loads a private study only when signed in, and tells the refusals apart', async () => {
  answers['/api/study/abcdEFGH.pgn'] = t => (t === 'lio_x' ? [200, '1. e4 *'] : [401]);
  answers['/api/study/limitedX.pgn'] = () => [403];
  await expect(api.fetchStudy('abcdEFGH')).rejects.toMatchObject({ signIn: true, message: expect.stringMatching(/private/) });
  await expect(api.fetchStudy('limitedX')).rejects.toMatchObject({ signIn: true, message: expect.stringMatching(/limits who can download/) });
  await signIn();
  expect(await api.fetchStudy('abcdEFGH')).toBe('1. e4 *');
  await expect(api.fetchStudy('limitedX')).rejects.toMatchObject({ signIn: false, message: expect.stringMatching(/Pat/) });
});
it('drops a sign-in that has run out, and still loads public studies', async () => {
  await signIn();
  answers['/api/study/abcdEFGH.pgn'] = t => (t ? [401] : [200, '1. d4 *']);
  expect(await api.fetchStudy('abcdEFGH')).toBe('1. d4 *');
  expect(api.account()).toBeNull();
});
it('signing out cancels the token', async () => {
  await signIn();
  answers['/api/token'] = () => [204];
  api.signOut();
  expect(asked.at(-1)).toMatchObject({ method: 'DELETE', auth: 'Bearer lio_x' });
  expect(api.account()).toBeNull();
});
