import { BLACK, WHITE } from './board.ts';

// The 8 symmetries of the square, as maps from a square to its image.
const SYMMETRIES: ReadonlyArray<(r: number, c: number) => [number, number]> = [
  (r, c) => [r, c],
  (r, c) => [c, r],
  (r, c) => [7 - r, 7 - c],
  (r, c) => [7 - c, 7 - r],
  (r, c) => [r, 7 - c],
  (r, c) => [7 - r, c],
  (r, c) => [c, 7 - r],
  (r, c) => [7 - c, r],
];

function transform(cells: Uint8Array, sym: (r: number, c: number) => [number, number]): string {
  const out = new Array<string>(64);
  for (let sq = 0; sq < 64; sq++) {
    const [r, c] = sym(sq >> 3, sq & 7);
    const v = cells[sq];
    out[r * 8 + c] = v === BLACK ? '0' : v === WHITE ? '1' : '.';
  }
  return out.join('');
}

/** All 8 symmetric images of a board, in the openings-file encoding. */
export function symmetricKeys(cells: Uint8Array): string[] {
  return SYMMETRIES.map((s) => transform(cells, s));
}

/**
 * Named openings, keyed by board pattern. Source: Egaroucid's openings.txt
 * (lines "<64 chars> <name>", '0' black, '1' white, '.' empty).
 */
export class OpeningBook {
  private byKey = new Map<string, string>();

  constructor(text: string) {
    for (const line of text.split('\n')) {
      const m = /^([01.]{64})\s+(.+)$/.exec(line.trim());
      if (m) this.byKey.set(m[1]!, m[2]!.trim());
    }
  }

  get size(): number {
    return this.byKey.size;
  }

  nameOf(cells: Uint8Array): string | undefined {
    for (const key of symmetricKeys(cells)) {
      const name = this.byKey.get(key);
      if (name) return name;
    }
    return undefined;
  }

  /** The name of the deepest named position along a game (names persist after leaving book). */
  nameAlong(positions: ReadonlyArray<{ cells: Uint8Array }>, upTo: number): string | undefined {
    let name: string | undefined;
    for (let i = 0; i <= upTo && i < positions.length; i++) {
      name = this.nameOf(positions[i]!.cells) ?? name;
    }
    return name;
  }
}
