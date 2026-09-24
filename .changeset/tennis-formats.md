---
"@zhuravlev-biz/padel-score-engine": minor
---

Tennis match formats. New optional `MatchConfig` fields: `sets: 1` (best of 1), `gamesPerSet` (4 | 6 | 8), `tieBreakAt` (games-all score for the tie-break, `null` = advantage sets), `tieBreakTo` (5 | 7 | 10; 5 is the ITF short-set tie-break, first to 5 with a deciding point at 4-4) and `finalSet` (`sameAsOthers` | `advantage` | `tieBreak10` | `matchTieBreak7` | `matchTieBreak10`). `superTieBreak` becomes optional and is equivalent to `finalSet: 'matchTieBreak10'`; `finalSet` wins when both are given. Match tie-breaks of either length keep `phase: 'superTieBreak'`.

New exports: `normalizeConfig(config)` (resolves defaults without rewriting the stored config), `setFinalSet(state, rule)` (mid-match deciding-set change), types `FinalSetRule` and `NormalizedConfig`. v1 configs and persisted `MatchState` JSON behave byte-identically.
