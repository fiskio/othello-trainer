import type { ProgressReport } from '../api.ts';

/** What each idea's mistakes are, named as a loss. */
const LEAK_NAMES: Record<string, string> = {
  corners: 'Corners not taken', 'x-squares': 'X-squares', 'c-squares': 'C-squares', 'threat-check': 'Corners handed over',
  wipeouts: 'Wipeouts', mobility: 'Moves left to them', quiet: 'Loud moves', pqm: 'Perfectly quiet moves missed',
  regions: 'Parity', edges: 'Edge moves',
};
/**
 * The habit that would have saved each kind of loss, as a check to make before moving. These are checks, not rules:
 * each lens trains when its idea decides and when it misleads.
 */
const IDEA_TIPS: Record<string, string> = {
  corners: 'When a corner is there to take, compare it with your best other move before deciding it can wait.',
  'x-squares': 'Before an X-square, check whether they can take the corner behind it next.',
  'c-squares': 'Before a C-square next to an empty corner, check whether they can take that corner along the edge.',
  'threat-check': 'Before each move, ask what it gives them, starting with: can they take a corner next?',
  wipeouts: 'When you’re low on discs, check that they can’t take every one of yours.',
  mobility: 'Compare how many moves each candidate leaves them, and how many you’ll have after their reply.',
  quiet: 'Among your good candidates, prefer the one that opens the fewest empty squares next to the discs it flips.',
  pqm: 'Look for a move that flips one disc and opens nothing new for them.',
  regions: 'With few empty squares left, count the regions: a move into an odd one usually keeps the last move there for you.',
  edges: 'Before an edge move, picture the edge after it, and whether they can wedge in or attack it.',
};
const KIND_TIPS = {
  judgment: 'Compare your candidates on the counts under “Why”: their safe moves, and yours after their reply.',
  reading: 'Before you play, find their best reply and what you have after it: these losses only showed a few moves on.',
} as const;

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** What cost the most discs this week: one idea, or judgment or reading as a whole. */
function biggestLeak(k: ProgressReport['kinds']): { name: string; discs: number; n: number; tip: string } | null {
  const options = [
    ...k.ideas.filter((i) => IDEA_TIPS[i.idea]).map((i) => ({ name: LEAK_NAMES[i.idea] ?? i.idea, discs: i.discs, n: i.n, tip: IDEA_TIPS[i.idea]! })),
    ...k.byKind.filter((x) => x.kind !== 'idea').map((x) => ({ name: x.kind === 'judgment' ? 'Judgment' : 'Reading ahead', discs: x.discs, n: x.n, tip: KIND_TIPS[x.kind as 'judgment' | 'reading'] })),
  ];
  return options.sort((a, b) => b.discs - a.discs)[0] ?? null;
}

/**
 * The end of a session in three lines, as a coach would put it: what went well, the one thing to work on (what cost
 * the most discs this week, and the check that saves them), and what's next. The numbers behind it are under Details.
 */
export function CoachNote({ results, mastered, report }: { results: { title: string; done: number; correct: number }[]; mastered: string[]; report: ProgressReport | null }) {
  const scored = results.filter((r) => r.done >= 2 && r.correct > 0);
  const best = [...scored].sort((a, b) => b.correct / b.done - a.correct / a.done || b.done - a.done)[0];
  const well = mastered.length ? `You mastered ${mastered.join(' and ')}.`
    : best ? `${best.title}: ${best.correct} of ${best.done} right.`
    : 'You put the time in. Every answer is measured, and what you missed comes back.';
  const leak = report ? biggestLeak(report.kinds) : null;
  // Seeing every move comes first: a move you don't see can't be judged.
  const vision = report?.vision?.[0];
  const next = report && (report.dueTomorrow > 0 ? `${plural(report.dueTomorrow, 'review')} tomorrow, then new positions.` : 'New positions tomorrow.');
  return (
    <div className="coach-note">
      <p><strong>Went well:</strong> {well}</p>
      {vision ? <p><strong>Work on:</strong> {vision.kind === 'diagonals' ? 'Seeing moves along diagonals.' : 'Whose turn it is.'} {vision.text}</p>
        : leak && <p><strong>Work on:</strong> {leak.name} cost you {leak.discs} discs this week ({plural(leak.n, 'mistake')}). {leak.tip}</p>}
      {next && <p><strong>Next:</strong> {next}{report!.streak > 1 ? ` A ${report!.streak}-day streak: keep it going.` : ''}</p>}
    </div>
  );
}
