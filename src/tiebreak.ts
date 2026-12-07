import { opponent } from "./serve.js";
import type { Team, TieBreakState } from "./types.js";

/**
 * Target of the Fast4 short tie-break (Tennis Australia Fast4 rules): first to 5
 * points, and at 4-4 the next point decides - i.e. no 2-point margin.
 */
export const SHORT_TIE_BREAK_TARGET = 5;

function winningMargin(target: number): number {
  return target === SHORT_TIE_BREAK_TARGET ? 1 : 2;
}

export function initTieBreak(target: number, initialServer: Team): TieBreakState {
  return { A: 0, B: 0, target, initialServer };
}

export function scoreTieBreakPoint(
  tb: TieBreakState,
  team: Team,
): { tieBreak: TieBreakState; won: boolean; winner: Team | null } {
  const tieBreak: TieBreakState = {
    ...tb,
    [team]: tb[team] + 1,
  };

  const won =
    tieBreak[team] >= tieBreak.target &&
    tieBreak[team] - tieBreak[opponent(team)] >= winningMargin(tieBreak.target);

  return { tieBreak, won, winner: won ? team : null };
}
