import { EMPTY, flipsFor, legalMoves, legalMovesFor, mustPass, opponent, play, type Player, type Position, count } from './board.ts';
import { isPerfectlyQuiet } from './concepts.ts';
import { frontierDiscs, openSquares, openness, poisonDiscs, stableDiscs } from './features.ts';
import { checklist, oddRegionMoves } from './ideas.ts';
import { parseSquare } from './notation.ts';
import { CORNERS, cornerForcingMoves } from './tactics.ts';

/**
 * Exercise rules shared by lessons and generated practice. A rule names what to find; the answer is
 * computed from the position, so it can't be wrong about the board.
 */
export type Rule =
  | { rule: 'any-legal' } // play any legal move
  | { rule: 'all-legal' } // click every legal move
  | { rule: 'flips'; move: string } // click every disc this move flips
  | { rule: 'pass-or-move' } // play a legal move, or pass if there is none
  | { rule: 'corner' } // take a corner
  | { rule: 'safe' } // a move after which the opponent can't take a corner
  | { rule: 'gives-corner' } // click every move that lets the opponent take a corner
  | { rule: 'stable' } // click every stable disc of the side to move
  | { rule: 'frontier' } // click every frontier disc of the side to move
  | { rule: 'fewest-replies' } // the move leaving the opponent the fewest moves
  | { rule: 'odd-regions' } // click every move into an odd region (an empty area with an odd number of squares)
  | { rule: 'checklist' } // the S1 move checklist: no corner given or X-square, then the quietest (a quiet corner first; late, the fewest replies)
  | { rule: 'quietest' } // the move with the lowest openness (fewest empty squares next to the flipped discs)
  | { rule: 'open-squares'; move: string } // click every empty square next to the discs this move flips
  | { rule: 'pqm' } // the perfectly quiet move
  | { rule: 'poison'; move: string } // the disc that makes this move loud
  | { rule: 'survive' } // a move after which the opponent can't wipe you out at once
  | { rule: 'wiped' } // click every move after which the opponent can wipe you out at once
  | { rule: 'corner-in'; n: number } // force a corner within n moves
  | { rule: 'moves'; moves: string[] }; // explicit answer (checked by tests and, for judgments, the engine)

/** Squares the player may click: legal moves, empty squares, discs, or a few named candidates (shown on the board). */
export type Targets = 'legal' | 'empty' | 'occupied' | string[];

export interface Answer {
  squares: number[];
  /** True: click all of `squares`, then check. False: one click on any of them answers. */
  all: boolean;
  /** Passing is the answer (only for 'pass-or-move'). */
  pass?: boolean;
  targets: Targets;
  /** A move to show as a translucent disc. */
  ghost?: number;
}

const givesCorner = (pos: Position, m: number, opp: Player) =>
  legalMovesFor(play(pos, m).cells, opp).some((r) => CORNERS.includes(r));

const minimising = (legal: number[], score: (m: number) => number) => {
  const scores = legal.map(score);
  const min = Math.min(...scores);
  return legal.filter((_, i) => scores[i] === min);
};

export function answerFor(pos: Position, t: Rule): Answer {
  const legal = legalMoves(pos);
  const opp: Player = opponent(pos.toMove);
  const one = (squares: number[], targets: Targets = 'legal'): Answer => ({ squares, all: false, targets });
  const set = (squares: number[], targets: Targets, ghost?: number): Answer => ({ squares, all: true, targets, ghost });
  switch (t.rule) {
    case 'any-legal': return one(legal);
    case 'all-legal': return set(legal, 'empty');
    case 'flips': return set(flipsFor(pos.cells, pos.toMove, parseSquare(t.move)), 'occupied', parseSquare(t.move));
    case 'pass-or-move': return mustPass(pos) ? { squares: [], all: false, pass: true, targets: 'empty' } : one(legal, 'empty');
    case 'corner': return one(legal.filter((m) => CORNERS.includes(m)));
    case 'safe': return one(legal.filter((m) => !givesCorner(pos, m, opp)));
    case 'gives-corner': return set(legal.filter((m) => givesCorner(pos, m, opp)), 'legal');
    case 'stable': {
      const stable = stableDiscs(pos.cells);
      return set([...pos.cells.keys()].filter((sq) => pos.cells[sq] === pos.toMove && stable.has(sq)), 'occupied');
    }
    case 'frontier': return set(frontierDiscs(pos.cells, pos.toMove), 'occupied');
    case 'fewest-replies': return one(minimising(legal, (m) => legalMovesFor(play(pos, m).cells, opp).length));
    case 'quietest': return one(minimising(legal, (m) => openness(pos, m)));
    case 'checklist': return one(checklist(pos).moves);
    case 'odd-regions': return set(oddRegionMoves(pos), 'legal');
    case 'open-squares': return set(openSquares(pos, parseSquare(t.move)), 'empty', parseSquare(t.move));
    case 'pqm': return one(legal.filter((m) => isPerfectlyQuiet(pos, m)));
    case 'poison': return { squares: poisonDiscs(pos, parseSquare(t.move)), all: false, targets: 'occupied', ghost: parseSquare(t.move) };
    case 'survive':
    case 'wiped': {
      const mine = (cells: Uint8Array) => {
        const c = count(cells);
        return pos.toMove === 1 ? c.black : c.white;
      };
      const survives = (m: number) => {
        const after = play(pos, m);
        return legalMovesFor(after.cells, opp).every((r) => mine(play({ cells: after.cells, toMove: opp }, r).cells) > 0);
      };
      return t.rule === 'survive' ? one(legal.filter(survives)) : set(legal.filter((m) => !survives(m)), 'legal');
    }
    case 'corner-in': return one(cornerForcingMoves(pos, { inMoves: t.n }));
    case 'moves': return one(t.moves.map(parseSquare));
  }
}

/** Squares a player can click for an answer of this kind. */
export function clickableFor(pos: Position, targets: Targets): number[] {
  if (Array.isArray(targets)) return targets.map(parseSquare);
  const idx = [...pos.cells.keys()];
  if (targets === 'empty') return idx.filter((i) => pos.cells[i] === EMPTY);
  if (targets === 'occupied') return idx.filter((i) => pos.cells[i] !== EMPTY);
  return legalMoves(pos);
}
