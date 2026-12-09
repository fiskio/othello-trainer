/**
 * Are you getting stronger? The clearest sign is the engine's verdict on your own moves in coached
 * games: how many discs each move lost on average, compared with the best move. Lower is better.
 */
export interface GameRecord {
  id: string;
  date: string; // UTC day finished, YYYY-MM-DD
  avgLoss: number; // discs lost per move, by the engine
  mine: number;
  theirs: number;
  strength: number; // the coach bot, 1-5
  spotted: number; // coach checks hit
  missed: number;
}

export const TREND_WINDOW = 5;
/** A change smaller than this between two 5-game averages is within a game's usual ups and downs. */
export const TREND_STEP = 1;

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const one = (x: number) => x.toFixed(1);

/** The average of each game and up to TREND_WINDOW - 1 games before it. */
export function rolling(games: GameRecord[]): number[] {
  return games.map((_, i) => mean(games.slice(Math.max(0, i - TREND_WINDOW + 1), i + 1).map((g) => g.avgLoss)));
}

/** One line on how it's going: the last five games against the five before, once there are six. */
export function trendHeadline(games: GameRecord[]): string | null {
  const n = games.length;
  if (n === 0) return null;
  if (n <= TREND_WINDOW) {
    return `${n === 1 ? 'One game' : `${n} games`} so far: ${one(mean(games.map((g) => g.avgLoss)))} discs lost per move on average. The trend shows from your ${TREND_WINDOW + 1}th game.`;
  }
  const lastGames = games.slice(-TREND_WINDOW);
  const prevGames = games.slice(-2 * TREND_WINDOW, -TREND_WINDOW);
  const last = mean(lastGames.map((g) => g.avgLoss));
  const prev = mean(prevGames.map((g) => g.avgLoss));
  const before = prevGames.length === TREND_WINDOW ? `the ${TREND_WINDOW} before` : `the ${prevGames.length === 1 ? 'game' : `${prevGames.length} games`} before`;
  const head = `Last ${TREND_WINDOW} games: ${one(last)} discs lost per move`;
  const strongerBot = mean(lastGames.map((g) => g.strength)) - mean(prevGames.map((g) => g.strength)) >= 0.5;
  if (prev - last >= TREND_STEP) return `${head}, down from ${one(prev)} in ${before}. You’re getting stronger.`;
  const note = strongerBot ? ' The bot is stronger now, which can push this up.' : '';
  if (last - prev >= TREND_STEP) return `${head}, up from ${one(prev)} in ${before}.${note}`;
  return `${head}, about the same as ${before} (${one(prev)}).${note}`;
}
