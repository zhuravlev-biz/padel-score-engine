import type {
  FinalSetRule,
  MatchConfig,
  MatchPhase,
  MatchState,
  NormalizedConfig,
  PointsMatchConfig,
} from "./types.js";

const SETS_TO_WIN: Record<MatchConfig["sets"], NormalizedConfig["setsToWin"]> = {
  1: 1,
  3: 2,
  5: 3,
};

// Runtime guards for configs that arrive untyped (persisted JSON, JS callers).
const VALID_SETS: readonly number[] = [1, 3, 5];
const VALID_GAMES_PER_SET: readonly number[] = [4, 6, 8];
const VALID_TIE_BREAK_TO: readonly number[] = [5, 7, 10];
const VALID_FINAL_SET: readonly string[] = [
  "sameAsOthers",
  "advantage",
  "tieBreak10",
  "matchTieBreak7",
  "matchTieBreak10",
];
const VALID_POINTS_END: readonly string[] = ["raceTo", "playAll"];
const MAX_POINTS_TARGET = 999;
const MAX_SERVE_CHANGE = 999;
export const DEFAULT_SERVE_CHANGE = 4;

/**
 * Whether the config describes a points match. `null` counts as absent: ports
 * and hand-written JSON may serialise the missing field that way.
 */
export function isPointsMatch(
  config: Readonly<MatchConfig>,
): config is Readonly<MatchConfig> & { pointsMatch: PointsMatchConfig } {
  return config.pointsMatch !== undefined && config.pointsMatch !== null;
}

function normalizePointsMatch(config: Readonly<PointsMatchConfig>): Required<PointsMatchConfig> {
  const { target } = config;
  if (!(Number.isInteger(target) && target >= 1 && target <= MAX_POINTS_TARGET)) {
    throw new RangeError(
      `pointsMatch.target must be an integer from 1 to ${MAX_POINTS_TARGET}, got ${target}`,
    );
  }
  const end = config.end ?? "raceTo";
  if (!VALID_POINTS_END.includes(end)) {
    throw new RangeError(`unknown pointsMatch.end rule ${end}`);
  }
  const serveChange = config.serveChange ?? DEFAULT_SERVE_CHANGE;
  if (!(Number.isInteger(serveChange) && serveChange >= 1 && serveChange <= MAX_SERVE_CHANGE)) {
    throw new RangeError(
      `pointsMatch.serveChange must be an integer from 1 to ${MAX_SERVE_CHANGE}, got ${serveChange}`,
    );
  }
  return { target, end, serveChange };
}

/**
 * Resolved points-match rules, or null for a set-based match. Unlike
 * `normalizeConfig` it validates nothing when the field is absent, so the
 * set-based paths that never normalized (a plain point, `getServingSide`) keep
 * their behaviour.
 */
export function pointsMatchRules(
  config: Readonly<MatchConfig>,
): Required<PointsMatchConfig> | null {
  return isPointsMatch(config) ? normalizeConfig(config).pointsMatch : null;
}

/**
 * Resolves every optional `MatchConfig` field to its effective value. Pure: the
 * input (which is persisted inside `MatchState`) is never rewritten, so v1
 * configs round-trip unchanged. `finalSet` wins over the legacy `superTieBreak`.
 *
 * Throws `RangeError` on a value outside the documented domain, and when
 * `tieBreakAt` is below `gamesPerSet - 1` (the set would then be won by the
 * tie-break with fewer than `gamesPerSet` games). The set fields are validated
 * for a points match too, although it does not play by them.
 */
export function normalizeConfig(config: Readonly<MatchConfig>): NormalizedConfig {
  if (!VALID_SETS.includes(config.sets)) {
    throw new RangeError(`sets must be 1, 3 or 5, got ${config.sets}`);
  }
  const gamesPerSet = config.gamesPerSet ?? 6;
  if (!VALID_GAMES_PER_SET.includes(gamesPerSet)) {
    throw new RangeError(`gamesPerSet must be 4, 6 or 8, got ${gamesPerSet}`);
  }
  const tieBreakTo = config.tieBreakTo ?? 7;
  if (!VALID_TIE_BREAK_TO.includes(tieBreakTo)) {
    throw new RangeError(`tieBreakTo must be 5, 7 or 10, got ${tieBreakTo}`);
  }
  if (config.finalSet !== undefined && !VALID_FINAL_SET.includes(config.finalSet)) {
    throw new RangeError(`unknown finalSet rule ${config.finalSet}`);
  }
  const tieBreakAt = config.tieBreakAt === undefined ? gamesPerSet : config.tieBreakAt;
  if (tieBreakAt !== null && !(Number.isInteger(tieBreakAt) && tieBreakAt >= gamesPerSet - 1)) {
    throw new RangeError(
      `tieBreakAt must be null or an integer >= gamesPerSet - 1 (${gamesPerSet - 1}), got ${tieBreakAt}`,
    );
  }
  return {
    sets: config.sets,
    setsToWin: SETS_TO_WIN[config.sets],
    scoringMode: config.scoringMode,
    gamesPerSet,
    tieBreakAt,
    tieBreakTo,
    finalSet: config.finalSet ?? (config.superTieBreak ? "matchTieBreak10" : "sameAsOthers"),
    firstServer: config.firstServer ?? "A",
    pointsMatch: isPointsMatch(config) ? normalizePointsMatch(config.pointsMatch) : null,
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
