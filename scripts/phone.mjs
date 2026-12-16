// The page walkers' phone mode (PHONE=1): the Pixel 10's screen, and a check of each screen they pass through.
// See docs/plans/14-slices.md, V4.

/** Chrome on the Pixel 10: 412 × 915 CSS pixels, a touch screen, and a phone's user agent (which caps the levels). */
export const PIXEL = {
  viewport: { width: 412, height: 915, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true },
  userAgent: 'Mozilla/5.0 (Linux; Android 17; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
};

/** The smallest a control can be and still be easy to tap with a thumb (Apple's 44 pt; Android asks 48 dp). */
export const TAP = 44;

/**
 * What doesn't fit the phone on the screen showing now: anything that makes the page wider than the screen, and any
 * control smaller than a thumb.
 */
export function fitProblems(page) {
  return page.evaluate((TAP) => {
    const name = (el) => {
      const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
      const text = (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 32);
      return `${el.tagName.toLowerCase()}${cls}${text ? ` "${text}"` : ''}`;
    };
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    const out = [];
    // An id used twice: an SVG's url(#id) then paints from whichever comes first, even a hidden one.
    const ids = [...document.querySelectorAll('[id]')].map((el) => el.id);
    const twice = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    if (twice.length) out.push(`the same id twice on the page: ${twice.slice(0, 4).join(', ')}`);
    const W = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > W + 1) {
      // The innermost elements that stick out past the screen's right edge.
      const past = (el) => shown(el) && el.getBoundingClientRect().right > W + 1;
      const wide = [...document.querySelectorAll('body *')].filter((el) => past(el) && ![...el.children].some(past));
      out.push(`wider than the screen (${document.documentElement.scrollWidth} px): ${wide.slice(0, 3).map(name).join(', ')}`);
    }
    for (const el of document.querySelectorAll('button, select, input:not([type=checkbox]):not([type=radio]), label:has(input), summary')) {
      if (!shown(el) || el.matches('.link')) continue; // a .link is a line of text in a list, tapped as the line
      const r = el.getBoundingClientRect();
      if (r.height < TAP - 0.5 || r.width < TAP - 0.5) out.push(`small to tap (${Math.round(r.width)}×${Math.round(r.height)}): ${name(el)}`);
    }
    return out;
  }, TAP);
}

/** Collects problems by the screen they were seen on, each once. */
export function fitLog() {
  const seen = new Map();
  return {
    async check(page, where) {
      for (const p of await fitProblems(page)) if (!seen.has(p)) seen.set(p, where);
    },
    report() {
      if (!seen.size) return 'phone: everything fits the 412 px screen, and every control is big enough to tap';
      return `phone: ${seen.size} problem${seen.size === 1 ? '' : 's'}\n${[...seen].map(([p, w]) => `  [${w}] ${p}`).join('\n')}`;
    },
    get count() { return seen.size; },
  };
}
