import { matchTieBreakTarget, normalizeConfig } from "./rules.js";
import { initTieBreak } from "./tiebreak.js";
import type { MatchConfig, MatchState } from "./types.js";

export function createMatch(config: MatchConfig): MatchState {
  const state: MatchState = {
    config,
    score: {
      A: { points: "0", games: 0, sets: 0, setGames: [0] },
      B: { points: "0", games: 0, sets: 0, setGames: [0] },
    },
    phase: "inProgress",
    serving: config.firstServer ?? "A",
    tieBreak: null,
    gameDeuceState: config.scoringMode === "starPoint" ? { failedAdvantageResets: 0 } : undefined,
    winner: null,
    announce: null,
    history: [],
  };

  const rules = normalizeConfig(config);
  // Points match: no games or sets, so no deuce state and no tie-break start.
  if (rules.pointsMatch !== null) {
    return {
      ...state,
      gameDeuceState: undefined,
      pointsMatch: { A: 0, B: 0, initialServer: state.serving },
    };
  }
  // Best of 1 whose only set is replaced by a match tie-break: start straight in it.
  const matchTarget = matchTieBreakTarget(rules.finalSet);
  if (rules.setsToWin === 1 && matchTarget !== null) {
    return { ...state, phase: "superTieBreak", tieBreak: initTieBreak(matchTarget, state.serving) };
  }
  return state;
}
