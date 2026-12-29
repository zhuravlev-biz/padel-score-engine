import {
  initialDeuceState,
  isFinalSet,
  isPointsMatch,
  isPristineSet,
  matchTieBreakTarget,
  normalizeConfig,
  setTieBreakRule,
} from "./rules.js";
import { initTieBreak } from "./tiebreak.js";
import type { FinalSetRule, MatchConfig, MatchState, ScoringMode } from "./types.js";

/**
 * Applies a deciding-set rule change (already written into `next.config`) to
 * the live phase, when the decider has not effectively started:
 *
 * - a pristine final set becomes a match tie-break when the new rule has one;
 * - a pristine match tie-break that replaced the final set (0-0 games) is
 *   re-targeted, or reopened as a full set when the new rule has none;
 * - a pristine final-set tie-break at games-all takes the new rule's form
 *   (match tie-break, 7/10-point tie-break, or no tie-break for `advantage`).
 *
 * Anywhere else only the config changes; the next set boundary applies it.
 */
function reconcileFinalSet(state: Readonly<MatchState>, next: MatchState): Readonly<MatchState> {
  if (!isFinalSet(state)) return next;
  const rules = normalizeConfig(next.config);
  const matchTarget = matchTieBreakTarget(rules.finalSet);

  if (matchTarget !== null && state.phase === "inProgress" && isPristineSet(state)) {
    return {
      ...next,
      phase: "superTieBreak",
      tieBreak: initTieBreak(matchTarget, state.serving),
      announce: null,
    };
  }

  const tb = state.tieBreak;
  if (tb === null || tb.A !== 0 || tb.B !== 0) return next;

  if (state.score.A.games === 0 && state.score.B.games === 0) {
    if (matchTarget === null) {
      return { ...next, phase: "inProgress", tieBreak: null, announce: null };
    }
    if (matchTarget === tb.target) return next;
    return {
      ...next,
      phase: "superTieBreak",
      tieBreak: initTieBreak(matchTarget, tb.initialServer),
      announce: null,
    };
  }

  const rule = setTieBreakRule(rules, true);
  if (rule === null) {
    return { ...next, phase: "inProgress", tieBreak: null, announce: null };
  }
  if (rule.phase === state.phase && rule.target === tb.target) return next;
  return {
    ...next,
    phase: rule.phase,
    tieBreak: initTieBreak(rule.target, tb.initialServer),
    announce: null,
  };
}

/**
 * Changes the deciding-set rule on a live match (`config.finalSet`). The legacy
 * `superTieBreak` flag is kept in sync (`true` exactly for `matchTieBreak10`). The phase converts as described in
 * `reconcileFinalSet`. Not a point: no history snapshot, not undoable on its
 * own; no-op (same reference) when finished or the effective rule already matches.
 *
 * All three `set*` helpers are no-ops (same reference) on a points match, which
 * has no sets, games or deuce: the config fields they write are ignored there.
 */
export function setFinalSet(state: Readonly<MatchState>, rule: FinalSetRule): Readonly<MatchState> {
  if (state.phase === "finished" || isPointsMatch(state.config)) return state;
  if (normalizeConfig(state.config).finalSet === rule) return state;
  const config: MatchConfig = {
    ...state.config,
    superTieBreak: rule === "matchTieBreak10",
    finalSet: rule,
  };
  return reconcileFinalSet(state, { ...state, config });
}

/**
 * Flips `config.superTieBreak` on a live match, e.g. when players decide
 * mid-match to skip the full final set. Beyond the config change, the current
 * phase is converted when the decider has not effectively started:
 *
 * - enable on a pristine final set (0-0 games, no points) → the set becomes a
 *   10-point super tie-break;
 * - enable on a pristine regular tie-break in the final set → upgraded to a
 *   super tie-break;
 * - disable on a pristine super tie-break → back to a full final set (at 0-0
 *   games) or a regular tie-break (at 6-6 games).
 *
 * In every other situation only the flag changes - winSet / checkSetWon
 * consult it at the next set boundary. No history snapshot is pushed: the
 * toggle is not a point and is not undoable on its own. No-op when the match
 * is finished or the flag already has the requested value.
 *
 * On a config that sets `finalSet` (which wins over the flag) this delegates
 * to `setFinalSet`: enable → `matchTieBreak10`; disable → `sameAsOthers` when
 * the current rule is a match tie-break of either length, otherwise a no-op.
 */
export function setSuperTieBreak(
  state: Readonly<MatchState>,
  enabled: boolean,
): Readonly<MatchState> {
  if (state.phase === "finished" || isPointsMatch(state.config)) return state;

  const { finalSet } = state.config;
  if (finalSet !== undefined) {
    if (!enabled && matchTieBreakTarget(finalSet) === null) return state;
    return setFinalSet(state, enabled ? "matchTieBreak10" : "sameAsOthers");
  }

  if (state.config.superTieBreak === enabled) return state;
  return reconcileFinalSet(state, {
    ...state,
    config: { ...state.config, superTieBreak: enabled },
  });
}

/**
 * Flips `config.scoringMode` on a live match, e.g. when players agree to
 * switch golden point to advantage after the first set without abandoning
 * the score. `scorePoint` reads `config.scoringMode` afresh on every call, so
 * the config rewrite alone changes the rules from the next point on; this
 * helper additionally resets `gameDeuceState` to the shape `createMatch`
 * would have produced for the new mode (star point tracks failed advantages,
 * the other two modes carry no counter). A switch mid-game therefore behaves
 * like a fresh game under the new mode: the deuce counter starts at zero and
 * the current points stand.
 *
 * Same contract as `setSuperTieBreak`: not a point, so no history snapshot is
 * pushed and the change is not undoable on its own; no-op (same reference)
 * when the match is finished or the mode already matches.
 */
export function setScoringMode(
  state: Readonly<MatchState>,
  mode: ScoringMode,
): Readonly<MatchState> {
  if (
    state.phase === "finished" ||
    isPointsMatch(state.config) ||
    state.config.scoringMode === mode
  ) {
    return state;
  }
  const config: MatchConfig = { ...state.config, scoringMode: mode };
  return { ...state, config, gameDeuceState: initialDeuceState(config) };
}
