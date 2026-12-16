// Publishes the device build to Cloudflare Pages (docs/plans/14-slices.md, V5): to the app's address, or with
// --preview to the preview address, which has its own scratch record (a different address is a different browser
// record), for trying a change before it goes to the address you train on.
//   node scripts/device/publish.mjs [--preview]
// Needs, once: a Cloudflare account, `npx wrangler login`, and Access in front of the project's addresses (the
// address and *.its-address, so the preview too): the build holds the book bank, which stays private.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PROJECT = process.env.PAGES_PROJECT ?? 'othello-trainer';
const preview = process.argv.includes('--preview');
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run('npm', ['run', 'build:device']);
const { version, files } = JSON.parse(readFileSync('dist-device/files.json', 'utf8'));
const big = files.filter((f) => f.size > 25 * 1024 * 1024);
if (big.length) throw new Error(`over Pages' 25 MiB limit: ${big.map((f) => f.path).join(', ')}`);
// The project is made on the first publish; after that this is a no-op that fails quietly.
spawnSync('npx', ['wrangler', 'pages', 'project', 'create', PROJECT, '--production-branch=main'], { stdio: 'ignore' });
run('npx', ['wrangler', 'pages', 'deploy', 'dist-device', `--project-name=${PROJECT}`, `--branch=${preview ? 'preview' : 'main'}`, '--commit-dirty=true']);
console.log(`published version ${version} to ${preview ? `preview.${PROJECT}.pages.dev` : `${PROJECT}.pages.dev`}`);
