---
"@zhuravlev-biz/padel-score-engine": minor
---

Points match: the fixed-points rally format of padel Americano / Mexicano socials. New optional `MatchConfig.pointsMatch` (`{ target, end?, serveChange? }`): every rally is worth one point and the match is played to `target` (integer 1..999). `end: 'raceTo'` (default) is won by the first team to reach `target`, with no margin; `end: 'playAll'` plays exactly `target` rallies, the higher count wins and equal counts are a draw (`phase: 'finished'`, `winner: null`). The serve passes to the other team every `serveChange` points (default 4, integer 1..999), and `getServingSide` starts every serve turn from the right.

The counts live in the new optional `MatchState.pointsMatch` (`{ A, B, initialServer }`), present only in a points match. `phase` stays `'inProgress'` until `'finished'` (no new `MatchPhase` value), and `score`, `tieBreak` and `gameDeuceState` keep their initial values. `sets`, `scoringMode` and `superTieBreak` stay required and validated but are ignored for play. Announcements are `'<server> — <receiver>'`, then `'Match <team>'` or `'Match drawn'`. `setScoringMode`, `setFinalSet` and `setSuperTieBreak` are no-ops on a points match.

New exported types: `PointsMatchConfig`, `PointsEndRule`, `PointsMatchState`. No new functions. `NormalizedConfig` gains `pointsMatch` (`{ target, end, serveChange }` with defaults resolved, or `null`), and `normalizeConfig` throws `RangeError` on an invalid points-match value. Configs without `pointsMatch`, and `MatchState` JSON persisted by 1.3.0, behave identically.
