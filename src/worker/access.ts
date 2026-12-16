/**
 * Who Cloudflare Access signed in, from the token it adds to every request it lets through (`Cf-Access-Jwt-Assertion`).
 * The Worker's `ctx.access` should say so directly, but on a Worker that also serves files it comes back empty, so the
 * token is checked here instead: its signature against the Access team's public keys, its issuer (the team), its
 * audience (one of our Access applications, when configured) and its times.
 * https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/
 */

interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }

const keysByTeam = new Map<string, { at: number; keys: Promise<Map<string, CryptoKey>> }>();

function base64url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/** The team's signing keys, by key id; fetched again after an hour, or when a token names a key not seen yet. */
async function teamKeys(team: string, fetcher: typeof fetch, refresh = false): Promise<Map<string, CryptoKey>> {
  const cached = keysByTeam.get(team);
  if (cached && !refresh && Date.now() - cached.at < 3600_000) return cached.keys;
  const keys = (async () => {
    const res = await fetcher(`${team}/cdn-cgi/access/certs`);
    if (!res.ok) throw new Error(`Access's keys: ${res.status}`);
    const { keys: jwks } = (await res.json()) as { keys: Jwk[] };
    const out = new Map<string, CryptoKey>();
    for (const k of jwks) {
      out.set(k.kid, await crypto.subtle.importKey('jwk', { kty: k.kty, n: k.n, e: k.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
    }
    return out;
  })();
  keysByTeam.set(team, { at: Date.now(), keys });
  keys.catch(() => keysByTeam.delete(team));
  return keys;
}

export interface AccessCheck { email: string | null; aud?: string[]; why?: string }

/**
 * The signed-in email from an Access token, or null with why not. `team`: the team's address, e.g.
 * https://soft-flower-fd89.cloudflareaccess.com. `audiences`: our Access applications' AUD tags (none: any of the team's).
 */
export async function accessEmail(token: string | null, team: string, audiences: string[] = [], fetcher: typeof fetch = fetch, now = Date.now()): Promise<AccessCheck> {
  if (!token) return { email: null, why: 'no Access token' };
  const parts = token.split('.');
  if (parts.length !== 3) return { email: null, why: 'not a token' };
  let header: { kid?: string; alg?: string };
  let claims: { iss?: string; aud?: string | string[]; exp?: number; nbf?: number; email?: string };
  try {
    header = JSON.parse(new TextDecoder().decode(base64url(parts[0]!)));
    claims = JSON.parse(new TextDecoder().decode(base64url(parts[1]!)));
  } catch {
    return { email: null, why: 'unreadable token' };
  }
  const aud = typeof claims.aud === 'string' ? [claims.aud] : (claims.aud ?? []);
  if (header.alg !== 'RS256' || !header.kid) return { email: null, aud, why: 'unexpected token algorithm' };
  let key = (await teamKeys(team, fetcher)).get(header.kid);
  if (!key) key = (await teamKeys(team, fetcher, true)).get(header.kid); // the keys rotate every six weeks
  if (!key) return { email: null, aud, why: 'signed by an unknown key' };
  const signed = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, base64url(parts[2]!), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!signed) return { email: null, aud, why: 'bad signature' };
  if (claims.iss !== team) return { email: null, aud, why: `issued by ${claims.iss}` };
  if (audiences.length && !aud.some((a) => audiences.includes(a))) return { email: null, aud, why: 'for another application' };
  const t = now / 1000;
  if (typeof claims.exp !== 'number' || claims.exp < t) return { email: null, aud, why: 'expired' };
  if (typeof claims.nbf === 'number' && claims.nbf > t + 60) return { email: null, aud, why: 'not valid yet' };
  if (!claims.email) return { email: null, aud, why: 'no email in the token' };
  return { email: claims.email, aud };
}
