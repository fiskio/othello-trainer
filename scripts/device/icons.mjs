// Draws the app's home-screen icons into src/web/device/public (docs/plans/14-slices.md, V5): a green board's centre
// with its four starting discs. Run again only to change the design.
//   node scripts/device/icons.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/web/device/public');

/** The icon at 512 × 512. `bleed`: the green fills the square (a maskable icon, which Android crops to its own shape). */
const svg = (bleed) => {
  const s = 96; // a square of the board
  const o = 256 - s; // the 2 × 2 centre, starting at
  const disc = (c, r, fill, stroke) => `<circle cx="${o + c * s + s / 2}" cy="${o + r * s + s / 2}" r="${s * 0.4}" fill="${fill}" stroke="${stroke}" stroke-width="3"/>`;
  const lines = [0, 1, 2, 3, 4].flatMap((i) => {
    const p = 256 - 2 * s + i * s;
    return [`<line x1="${p}" y1="64" x2="${p}" y2="448"/>`, `<line x1="64" y1="${p}" x2="448" y2="${p}"/>`];
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    ${bleed ? '<rect width="512" height="512" fill="#138a5c"/>' : '<rect x="16" y="16" width="480" height="480" rx="96" fill="#138a5c"/>'}
    <g stroke="#0d5c3d" stroke-width="4">${lines}</g>
    ${disc(0, 0, '#fffdf8', '#0d3d28')}${disc(1, 0, '#161a18', '#0d3d28')}${disc(0, 1, '#161a18', '#0d3d28')}${disc(1, 1, '#fffdf8', '#0d3d28')}
  </svg>`;
};

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage();
for (const [name, size, bleed] of [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['icon-maskable-512.png', 512, true]]) {
  await page.setViewport({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${svg(bleed)}`);
  await page.screenshot({ path: path.join(OUT, name), omitBackground: true });
}
await browser.close();
console.log(`icons written to ${path.relative(process.cwd(), OUT)}`);
