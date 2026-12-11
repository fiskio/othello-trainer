import { BLACK } from '../../core/board.ts';
import { headline, type Comparison, type MoveFacts } from '../../core/compare.ts';

type Better = 'x' | 'y' | null;
/** Which of two counts is better: `lower` when fewer is better. */
const better = (x: number, y: number, lower: boolean): Better => (x === y ? null : (x < y) === lower ? 'x' : 'y');

const options = (o: MoveFacts['yours']) => (o === null ? '–' : o.moves === 0 ? 'none' : `${o.moves} · ${o.safe} safe`);
const corners = (f: MoveFacts) => [f.takesCorner ? `takes ${f.move}` : '', f.gives.length ? `gives ${f.gives.join(', ')}` : ''].filter(Boolean).join(', ') || '–';
const odd = (n: number) => `${n} · ${n % 2 ? 'odd' : 'even'}`;

/**
 * Your move and the best one side by side, as a coach compares them: what each leaves the opponent, their best
 * reply, what you have after it, how many empty squares each opens, corners, and late on the region each plays
 * into. The better count in each row is in bold; a sentence above names the difference that matters most.
 */
export function MoveCompare({ compare, said, labels = ['yours', 'best'] }: { compare: Comparison; said?: Set<string>; labels?: [string, string] }) {
  const other = compare.side === BLACK ? 'White' : 'Black';
  const { chosen: x, best: y } = compare;
  const rows: [string, string, string, Better][] = [
    [`${other}’s moves`, options(x.theirs), options(y.theirs), better(x.theirs.safe, y.theirs.safe, true)],
    [`${other}’s best reply`, x.reply ?? '–', y.reply ?? '–', null],
    ['Your moves then', options(x.yours), options(y.yours), x.yours && y.yours ? better(x.yours.safe, y.yours.safe, false) : null],
    ['Empty squares it opens', String(x.opens), String(y.opens), better(x.opens, y.opens, true)],
  ];
  if (x.takesCorner || y.takesCorner || x.gives.length || y.gives.length) {
    const score = (f: MoveFacts) => (f.takesCorner ? 1 : 0) - f.gives.length;
    rows.push(['Corners', corners(x), corners(y), better(score(x), score(y), false)]);
  }
  if (x.free || y.free || x.takesEdge || y.takesEdge || x.xAttack || y.xAttack) {
    const kind = (f: MoveFacts) => [f.free ? 'a free move' : '', f.takesEdge ? 'takes over the edge' : '', f.xAttack ? 'an X-square attack' : ''].filter(Boolean).join(', ') || '–';
    rows.push(['Kind of move', kind(x), kind(y), null]);
  }
  if (x.region !== null && y.region !== null) {
    rows.push(['Region it plays into', odd(x.region), odd(y.region), x.region % 2 === y.region % 2 ? null : x.region % 2 ? 'x' : 'y']);
  }
  const text = headline(compare, said);
  return (
    <div className="compare">
      {text && <p>{text}</p>}
      <table className="compare-table">
        <thead>
          <tr><th /><th>{x.move} <span className="hint">{labels[0]}</span></th><th>{y.move} <span className="hint">{labels[1]}</span></th></tr>
        </thead>
        <tbody>
          {rows.map(([label, a, b, win]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className={win === 'x' ? 'better' : ''}>{a}</td>
              <td className={win === 'y' ? 'better' : ''}>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Safe: a move that opens no new corner for the other side.</p>
    </div>
  );
}
