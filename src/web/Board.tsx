import { useId, useState } from 'react';
import { BLACK, EMPTY, WHITE, type Position } from '../core/board.ts';

// Classic tournament board: green felt in a light wood frame, coordinates on the frame,
// star points at the corners of the central 4x4, evaluations written on the legal squares.
const SQ = 64;
const PAD = { left: 30, top: 30, right: 16, bottom: 34 };
const BOARD = SQ * 8;
const WIDTH = PAD.left + BOARD + PAD.right;
const HEIGHT = PAD.top + BOARD + PAD.bottom;
const FILES = 'ABCDEFGH';

export interface SquareMark {
  sq: number;
  text: string;
  best: boolean;
  provisional: boolean;
}

/** Training overlays: squares picked by the player, and how a submitted answer turned out. */
export interface Selection {
  picked: number[];
  correct?: number[]; // right picks (green)
  missed?: number[]; // should have been picked (amber)
  wrong?: number[]; // picked but wrong (red)
}

interface BoardProps {
  position: Position;
  legal: number[];
  marks: SquareMark[]; // evaluation labels; empty when evaluations are hidden
  showLegalDots: boolean;
  lastMove: number | null;
  footerLeft: string;
  footerRight: string;
  onPlay: (sq: number) => void;
  /** Squares that respond to clicks; defaults to `legal`. Drills make every square clickable. */
  clickable?: number[];
  selection?: Selection;
  /** A move shown as a translucent disc (e.g. "which discs does this move flip?"). */
  ghost?: { sq: number; player: typeof BLACK | typeof WHITE };
  /** What a picked move gives: the opponent's replies (small discs in their colour), corners ringed red. */
  preview?: { replies: number[]; corners: number[] };
  /**
   * Why a square is a move: each line it flips along, from the square to the disc that closes it, with the discs it
   * flips dotted. `theirs`: the line is the other side's (the square is their move, not yours).
   */
  lines?: { from: number; to: number; flips: number[]; theirs?: boolean }[];
}

export function Board({ position, legal, marks, showLegalDots, lastMove, footerLeft, footerRight, onPlay, clickable, selection, ghost, preview, lines }: BoardProps) {
  const [hover, setHover] = useState<number | null>(null);
  // Each board names its own gradients: a board kept on the page while hidden (a session behind another tab) would
  // otherwise lend its ids to the one showing, and gradients inside a hidden SVG don't paint, so no discs, no wood.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const ref = (name: string) => `url(#${name}-${uid})`;
  const replier = position.toMove === BLACK ? 'white' : 'black';
  const legalSet = new Set(legal);
  // The hover disc shows only on moves, so where an empty square that isn't a move takes a click, finding the moves is
  // the exercise and the disc would give them away: none then.
  const hoverDisc = (clickable ?? legal).every((sq) => position.cells[sq] !== EMPTY || legalSet.has(sq));
  const ring = (sq: number): string | null => {
    if (!selection) return null;
    if (selection.wrong?.includes(sq)) return 'ring-wrong';
    if (selection.missed?.includes(sq)) return 'ring-missed';
    if (selection.correct?.includes(sq)) return 'ring-correct';
    return selection.picked.includes(sq) ? 'ring-picked' : null;
  };
  const markBySq = new Map(marks.map((m) => [m.sq, m]));
  const x = (sq: number) => PAD.left + (sq & 7) * SQ;
  const y = (sq: number) => PAD.top + (sq >> 3) * SQ;

  return (
    <svg className="board" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Othello board">
      <defs>
        <linearGradient id={`wood-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6e2b8" />
          <stop offset="1" stopColor="#e6c68e" />
        </linearGradient>
        <radialGradient id={`disc-black-${uid}`} cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#5a5a5a" />
          <stop offset="0.45" stopColor="#1c1c1c" />
          <stop offset="1" stopColor="#050505" />
        </radialGradient>
        <radialGradient id={`disc-white-${uid}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#f1f1f1" />
          <stop offset="1" stopColor="#cfcfcf" />
        </radialGradient>
        <filter id={`disc-shadow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="1.6" stdDeviation="1.4" floodColor="#000" floodOpacity="0.35" />
        </filter>
      </defs>

      <rect x="1" y="1" width={WIDTH - 2} height={HEIGHT - 2} rx="6" fill={ref('wood')} stroke="#c9a467" strokeWidth="2" />
      {FILES.split('').map((f, i) => (
        <text key={f} className="coord" x={PAD.left + i * SQ + SQ / 2} y={PAD.top - 9} textAnchor="middle">{f}</text>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <text key={i} className="coord" x={PAD.left / 2} y={PAD.top + i * SQ + SQ / 2 + 6} textAnchor="middle">{i + 1}</text>
      ))}

      <rect x={PAD.left} y={PAD.top} width={BOARD} height={BOARD} fill="#138a5c" />
      {Array.from({ length: 9 }, (_, i) => (
        <g key={i} stroke="#10261b" strokeWidth={i === 0 || i === 8 ? 3 : 1.4}>
          <line x1={PAD.left + i * SQ} y1={PAD.top} x2={PAD.left + i * SQ} y2={PAD.top + BOARD} />
          <line x1={PAD.left} y1={PAD.top + i * SQ} x2={PAD.left + BOARD} y2={PAD.top + i * SQ} />
        </g>
      ))}
      {[[2, 2], [6, 2], [2, 6], [6, 6]].map(([c, r]) => (
        <circle key={`${c}${r}`} cx={PAD.left + c! * SQ} cy={PAD.top + r! * SQ} r="4.5" fill="#10261b" />
      ))}

      {Array.from(position.cells, (disc, sq) => {
        if (disc === BLACK || disc === WHITE) {
          const black = disc === BLACK;
          return (
            <g key={sq}>
              <circle cx={x(sq) + SQ / 2} cy={y(sq) + SQ / 2} r={SQ * 0.42}
                fill={ref(`disc-${black ? 'black' : 'white'}`)} filter={ref('disc-shadow')} />
              {sq === lastMove && (
                <rect x={x(sq) + SQ / 2 - 5} y={y(sq) + SQ / 2 - 5} width="10" height="10" rx="1.5"
                  fill={black ? '#f5f5f5' : '#1a1a1a'} />
              )}
            </g>
          );
        }
        if (!legalSet.has(sq)) return null;
        const mark = markBySq.get(sq);
        return (
          <g key={sq}>
            {hover === sq && hoverDisc && (
              <circle cx={x(sq) + SQ / 2} cy={y(sq) + SQ / 2} r={SQ * 0.42}
                fill={ref(`disc-${position.toMove === BLACK ? 'black' : 'white'}`)} opacity="0.4" />
            )}
            {mark ? (
              <text className={`eval${mark.best ? ' best' : ''}${mark.provisional ? ' provisional' : ''}`}
                x={x(sq) + SQ / 2} y={y(sq) + SQ / 2 + 9} textAnchor="middle">{mark.text}</text>
            ) : showLegalDots && hover !== sq ? (
              <circle cx={x(sq) + SQ / 2} cy={y(sq) + SQ / 2} r="5" fill="#0b3d27" opacity="0.55" />
            ) : null}
          </g>
        );
      })}

      {ghost && (
        <circle cx={x(ghost.sq) + SQ / 2} cy={y(ghost.sq) + SQ / 2} r={SQ * 0.42}
          fill={ref(`disc-${ghost.player === BLACK ? 'black' : 'white'}`)} opacity="0.55" />
      )}
      {preview?.replies.map((sq) => (
        <circle key={`reply-${sq}`} className={`reply reply-${replier}`} cx={x(sq) + SQ / 2} cy={y(sq) + SQ / 2} r={SQ * 0.14} />
      ))}
      {preview?.corners.map((sq) => (
        <circle key={`gives-${sq}`} className="sel ring-wrong" cx={x(sq) + SQ / 2} cy={y(sq) + SQ / 2} r={SQ * 0.46} />
      ))}
      {lines?.map((l) => (
        <g key={`line-${l.from}-${l.to}`} className={`flip${l.theirs ? ' theirs' : ''}`}>
          <line x1={x(l.from) + SQ / 2} y1={y(l.from) + SQ / 2} x2={x(l.to) + SQ / 2} y2={y(l.to) + SQ / 2} />
          {l.flips.map((f) => <circle key={f} cx={x(f) + SQ / 2} cy={y(f) + SQ / 2} r={SQ * 0.12} />)}
        </g>
      ))}
      {Array.from({ length: 64 }, (_, sq) => {
        const cls = ring(sq);
        return cls ? <circle key={`ring-${sq}`} className={`sel ${cls}`} cx={x(sq) + SQ / 2} cy={y(sq) + SQ / 2} r={SQ * 0.46} /> : null;
      })}

      {/* Hit targets, drawn last so labels don't swallow clicks. */}
      {(clickable ?? legal).map((sq) => (
        <rect key={sq} x={x(sq)} y={y(sq)} width={SQ} height={SQ} fill="transparent" className="hit"
          // The hover disc is the mouse's: a tap on a phone would leave it behind on the square.
          onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(sq)} onPointerLeave={() => setHover(null)} onClick={() => onPlay(sq)} />
      ))}

      <text className="footer" x={PAD.left} y={HEIGHT - 11}>{footerLeft}</text>
      <text className="footer" x={PAD.left + BOARD} y={HEIGHT - 11} textAnchor="end">{footerRight}</text>
    </svg>
  );
}
