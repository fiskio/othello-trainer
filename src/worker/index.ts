/**
 * The Worker that serves the trainer (wrangler.jsonc): its files, and the sync store's routes (V6). Cloudflare Access
 * signs every request in; `ctx.access` says who.
 */
import { handleSync, type D1Like } from './sync.ts';

interface Env {
  DB: D1Like;
  ASSETS: { fetch(request: Request): Promise<Response> };
}
interface Context {
  access?: { getIdentity(): Promise<{ email?: string } | undefined> };
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/sync/')) {
      const identity = await ctx.access?.getIdentity().catch(() => undefined);
      return handleSync(request, env.DB, identity?.email ?? null);
    }
    return env.ASSETS.fetch(request);
  },
};
