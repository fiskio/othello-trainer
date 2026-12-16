// On a phone the engine searches on the phone's own cores, one thread, about half as fast as the Mac's
// (docs/plans/14-spike-b1-engine.md), so the analysis board and the engine you play stop at level 12 there.
export const onPhone = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

export const PHONE_MAX_LEVEL = 12;

/** The levels this device offers: all of them, or up to level 12 on a phone. */
export const levelsHere = (levels: number[]) => (onPhone ? levels.filter((l) => l <= PHONE_MAX_LEVEL) : levels);
