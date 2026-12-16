/**
 * The Worker that serves the trainer (wrangler.jsonc): its files, and the sync store's routes (V6). Cloudflare Access
 * signs every request in. `ctx.access` should say who, but on this Worker (which also serves files) it comes back
 * empty, so Access's token is checked instead (access.ts).
 */
import { accessEmail } from './access.ts';
import { handleSync, type D1Like } from './sync.ts';

interface Env {
  DB: D1Like;
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** The Access team's address, e.g. https://soft-flower-fd89.cloudflareaccess.com. */
  ACCESS_TEAM: string;
  /** Our Access applications' AUD tags, comma-separated (empty: any of the team's). */
  ACCESS_AUD?: string;
}
interface Context {
  access?: { getIdentity(): Promise<{ email?: string } | undefined> };
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/sync/')) {
      let email = (await ctx.access?.getIdentity().catch(() => undefined))?.email ?? null;
      if (!email) {
        const audiences = (env.ACCESS_AUD ?? '').split(',').map((a) => a.trim()).filter(Boolean);
        const check = await accessEmail(request.headers.get('cf-access-jwt-assertion'), env.ACCESS_TEAM, audiences);
        email = check.email;
        if (!email) console.log(`sync refused: ${check.why}; token for ${check.aud?.join(', ') ?? 'none'}`);
        else if (!audiences.length) console.log(`sync for an application not yet listed in ACCESS_AUD: ${check.aud?.join(', ')}`);
      }
      return handleSync(request, env.DB, email);
    }
    return env.ASSETS.fetch(request);
  },
};
