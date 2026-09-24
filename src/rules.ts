import type {
  FinalSetRule,
  MatchConfig,
  MatchPhase,
  MatchState,
  NormalizedConfig,
} from "./types.js";

const SETS_TO_WIN: Record<MatchConfig["sets"], NormalizedConfig["setsToWin"]> = {
  1: 1,
  3: 2,
  5: 3,
};

/**
 * Resolves every optional `MatchConfig` field to its effective value. Pure: the
 * input (which is persisted inside `MatchState`) is never rewritten, so v1
 * configs round-trip unchanged. `finalSet` wins over the legacy `superTieBreak`.
 */
export function normalizeConfig(config: Readonly<MatchConfig>): NormalizedConfig {
  const gamesPerSet = config.gamesPerSet ?? 6;
  const tieBreakAt = config.tieBreakAt === undefined ? gamesPerSet : config.tieBreakAt;
  if (tieBreakAt !== null && !(Number.isInteger(tieBreakAt) && tieBreakAt >= 1)) {
    throw new RangeError(`tieBreakAt must be a positive integer or null, got ${tieBreakAt}`);
  }
  return {
    sets: config.sets,
    setsToWin: SETS_TO_WIN[config.sets],
    scoringMode: config.scoringMode,
    gamesPerSet,
    tieBreakAt,
    tieBreakTo: config.tieBreakTo ?? 7,
    finalSet: config.finalSet ?? (config.superTieBreak ? "matchTieBreak10" : "sameAsOthers"),
    firstServer: config.firstServer ?? "A",
  };
}

/** Length of the match tie-break that replaces the deciding set, or null. */
export function matchTieBreakTarget(rule: FinalSetRule): 7 | 10 | null {
  if (rule === "matchTieBreak7") return 7;
  if (rule === "matchTieBreak10") return 10;
  return null;
}

export function isFinalSet(state: Readonly<MatchState>): boolean {
  const oneShort = normalizeConfig(state.config).setsToWin - 1;
  return state.score.A.sets === oneShort && state.score.B.sets === oneShort;
}

export interface SetTieBreakRule {
  /** Games-all score (or higher, if reached some other way) that starts it. */
  at: number;
  target: number;
  phase: Extract<MatchPhase, "tieBreak" | "superTieBreak">;
}

/**
 * The tie-break that decides the current set, or null for an advantage set.
 * A match tie-break rule surfaces here only when the deciding set was already
 * under way as a full set when the rule was switched on (`setFinalSet` /
 * `setSuperTieBreak`); it is then played at games-all in place of a regular one.
 */
export function setTieBreakRule(
  rules: Readonly<NormalizedConfig>,
  finalSet: boolean,
): SetTieBreakRule | null {
  if (finalSet) {
    const at = rules.tieBreakAt ?? rules.gamesPerSet;
    const matchTarget = matchTieBreakTarget(rules.finalSet);
    if (matchTarget !== null) return { at, target: matchTarget, phase: "superTieBreak" };
    if (rules.finalSet === "advantage") return null;
    if (rules.finalSet === "tieBreak10") return { at, target: 10, phase: "tieBreak" };
  }
  if (rules.tieBreakAt === null) return null;
  return { at: rules.tieBreakAt, target: rules.tieBreakTo, phase: "tieBreak" };
}

export function initialDeuceState(config: Readonly<MatchConfig>): MatchState["gameDeuceState"] {
  return config.scoringMode === "starPoint" ? { failedAdvantageResets: 0 } : undefined;
}

export function isPristineSet(state: Readonly<MatchState>): boolean {
  return (
    state.score.A.games === 0 &&
    state.score.B.games === 0 &&
    state.score.A.points === "0" &&
    state.score.B.points === "0"
  );
}
