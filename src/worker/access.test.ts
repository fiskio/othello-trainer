import { describe, expect, it } from 'vitest';
import { accessEmail } from './access.ts';

const TEAM = 'https://team.cloudflareaccess.com';
const b64url = (bytes: Uint8Array | string) => Buffer.from(bytes).toString('base64url');

/** A key pair like Access's, its public keys as the team's certs endpoint serves them, and a way to sign tokens. */
async function team(kid = `k-${crypto.randomUUID()}`) {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const fetches: string[] = [];
  const fetcher = (async (url: string) => {
    fetches.push(String(url));
    return new Response(JSON.stringify({ keys: [{ kid, kty: 'RSA', alg: 'RS256', n: jwk.n, e: jwk.e }] }));
  }) as typeof fetch;
  const sign = async (claims: Record<string, unknown>, header: Record<string, unknown> = { alg: 'RS256', kid }) => {
    const body = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
    const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body)));
    return `${body}.${b64url(sig)}`;
  };
  return { fetcher, sign, fetches };
}
const now = Date.UTC(2026, 11, 16, 21);
const good = { iss: TEAM, aud: ['app-aud'], email: 'me@example.com', exp: now / 1000 + 3600, nbf: now / 1000 - 60 };

describe('the Access token', () => {
  it('gives the email of a token signed by the team, for our application, in date', async () => {
    const t = await team();
    expect((await accessEmail(await t.sign(good), TEAM, ['app-aud'], t.fetcher, now)).email).toBe('me@example.com');
    // Without a list of applications, any of the team's will do.
    expect((await accessEmail(await t.sign(good), TEAM, [], t.fetcher, now)).email).toBe('me@example.com');
  });

  it('refuses anything else', async () => {
    const kid = `k-${crypto.randomUUID()}`;
    const t = await team(kid);
    const refused = async (token: string | null, auds = ['app-aud']) => (await accessEmail(token, TEAM, auds, t.fetcher, now)).why;
    expect(await refused(null)).toBe('no Access token');
    expect(await refused(await t.sign({ ...good, iss: 'https://other.cloudflareaccess.com' }))).toMatch(/issued by/);
    expect(await refused(await t.sign({ ...good, aud: ['someone-else'] }))).toBe('for another application');
    expect(await refused(await t.sign({ ...good, exp: now / 1000 - 1 }))).toBe('expired');
    expect(await refused(await t.sign({ ...good, email: undefined }))).toBe('no email in the token');
    // Signed by another key pair, or altered after signing.
    const forger = await team(kid); // the team's key name, its own key
    expect(await refused(await forger.sign(good))).toBe('bad signature');
    const [h, , s] = (await t.sign(good)).split('.');
    expect(await refused(`${h}.${b64url(JSON.stringify({ ...good, email: 'mallory@example.com' }))}.${s}`)).toBe('bad signature');
  });

  it('fetches the keys again for a key it hasn’t seen (they rotate)', async () => {
    const t = await team('rotated');
    const token = await t.sign(good, { alg: 'RS256', kid: 'not-yet-known' });
    expect((await accessEmail(token, 'https://rotating.cloudflareaccess.com', [], t.fetcher, now)).why).toBe('signed by an unknown key');
    expect(t.fetches.length).toBe(2);
  });
});
