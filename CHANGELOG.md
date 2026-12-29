# padel-score-engine

## 1.4.0

### Minor Changes

- e761ea3: Points match: the fixed-points rally format of padel Americano / Mexicano socials. New optional `MatchConfig.pointsMatch` (`{ target, end?, serveChange? }`): every rally is worth one point and the match is played to `target` (integer 1..999). `end: 'raceTo'` (default) is won by the first team to reach `target`, with no margin; `end: 'playAll'` plays exactly `target` rallies, the higher count wins and equal counts are a draw (`phase: 'finished'`, `winner: null`). The serve passes to the other team every `serveChange` points (default 4, integer 1..999), and `getServingSide` starts every serve turn from the right.

  The counts live in the new optional `MatchState.pointsMatch` (`{ A, B, initialServer }`), present only in a points match. `phase` stays `'inProgress'` until `'finished'` (no new `MatchPhase` value), and `score`, `tieBreak` and `gameDeuceState` keep their initial values. `sets`, `scoringMode` and `superTieBreak` stay required and validated but are ignored for play. Announcements are `'<server> — <receiver>'`, then `'Match <team>'` or `'Match drawn'`. `setScoringMode`, `setFinalSet` and `setSuperTieBreak` are no-ops on a points match.

  New exported types: `PointsMatchConfig`, `PointsEndRule`, `PointsMatchState`. No new functions. `NormalizedConfig` gains `pointsMatch` (`{ target, end, serveChange }` with defaults resolved, or `null`), and `normalizeConfig` throws `RangeError` on an invalid points-match value. Configs without `pointsMatch`, and `MatchState` JSON persisted by 1.3.0, behave identically.

## 1.3.0

### Minor Changes

- 6028ae4: Tennis match formats. New optional `MatchConfig` fields: `sets: 1` (best of 1), `gamesPerSet` (4 | 6 | 8), `tieBreakAt` (games-all score that starts the tie-break, at least `gamesPerSet - 1`; `null` = advantage sets), `tieBreakTo` (5 | 7 | 10; 5 is the Fast4 short tie-break, first to 5 with a deciding point at 4-4) and `finalSet` (`sameAsOthers` | `advantage` | `tieBreak10` | `matchTieBreak7` | `matchTieBreak10`). `superTieBreak` stays required and keeps meaning `finalSet: 'matchTieBreak10'`; `finalSet` wins when both are given. Match tie-breaks of either length keep `phase: 'superTieBreak'`.

  New exports: `normalizeConfig(config)` (resolves defaults without rewriting the stored config; throws `RangeError` on values outside the documented domain), `setFinalSet(state, rule)` (mid-match deciding-set change), types `FinalSetRule` and `NormalizedConfig`. Configs without the new fields, and `MatchState` JSON persisted by 1.2.0, behave byte-identically. `MatchConfig['sets']` widens to `1 | 3 | 5`, so exhaustive switches over it need a `1` case.

## 1.2.0

### Minor Changes

- 7189386: New export: `setScoringMode(state, mode)` — flips `config.scoringMode` on a live match. The new rules apply from the next point and the current points stand; `gameDeuceState` is reset to the shape `createMatch` produces for the new mode (star point restarts its failed-advantage counter at zero). Same contract as `setSuperTieBreak`: no history snapshot, no-op on a finished match or when the mode already matches.

## 1.1.0

### Minor Changes

- effcf7f: Super tie-break now replaces the final set. When `superTieBreak` is enabled and the set score becomes level going into the decider (1-1 in best of 3, 2-2 in best of 5), a 10-point super tie-break starts immediately instead of a full final set. If the flag is enabled mid-match after the final set has already started as a full set, that set continues and a super tie-break is played at 6-6 in place of a regular tie-break.

  New export: `setSuperTieBreak(state, enabled)` — flips the option on a live match, converting a pristine decider (or pristine decider tie-break) between full-set and super tie-break form in both directions.

## Changelog
