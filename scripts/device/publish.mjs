// Publishes the device build to Cloudflare (docs/plans/14-slices.md, V5) as static files on Workers, configured in
// wrangler.jsonc: to the app's address, or with --preview to the preview address, a Worker of its own with its own
// scratch record (a different address is a different browser record), for trying a change before it goes to the
// address you train on.
//   node scripts/device/publish.mjs [--preview]
// Needs, once: `npx wrangler login`, and Cloudflare Access on both addresses: the build holds the book bank, which
// stays private. It refuses to publish to an address that answers without the login.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const preview = process.argv.includes('--preview');
const ADDRESS = preview ? 'https://othello-trainer-preview.othello-trainer.workers.dev/' : 'https://othello-trainer.othello-trainer.workers.dev/';
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

// Behind the login, the address sends you to Cloudflare Access to sign in.
const res = await fetch(ADDRESS, { redirect: 'manual' }).catch((e) => ({ status: 0, headers: new Headers(), error: e }));
const login = res.status >= 300 && res.status < 400 && /cloudflareaccess\.com/.test(res.headers.get('location') ?? '');
if (!login) {
  console.error(`${ADDRESS} answers without the login (${res.status}${res.error ? `: ${res.error.message}` : ''}): turn on Cloudflare Access first.`);
  process.exit(1);
}

run('npm', ['run', 'build:device']);
const { version, files } = JSON.parse(readFileSync('dist-device/files.json', 'utf8'));
const big = files.filter((f) => f.size > 25 * 1024 * 1024);
if (big.length) throw new Error(`over the 25 MiB limit for a file: ${big.map((f) => f.path).join(', ')}`);
run('npx', ['wrangler', 'deploy', ...(preview ? ['--env', 'preview'] : [])]);
console.log(`published version ${version} to ${ADDRESS}`);
