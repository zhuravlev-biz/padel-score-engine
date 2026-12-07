---
"@zhuravlev-biz/padel-score-engine": minor
---

Tennis match formats. New optional `MatchConfig` fields: `sets: 1` (best of 1), `gamesPerSet` (4 | 6 | 8), `tieBreakAt` (games-all score that starts the tie-break, at least `gamesPerSet - 1`; `null` = advantage sets), `tieBreakTo` (5 | 7 | 10; 5 is the Fast4 short tie-break, first to 5 with a deciding point at 4-4) and `finalSet` (`sameAsOthers` | `advantage` | `tieBreak10` | `matchTieBreak7` | `matchTieBreak10`). `superTieBreak` stays required and keeps meaning `finalSet: 'matchTieBreak10'`; `finalSet` wins when both are given. Match tie-breaks of either length keep `phase: 'superTieBreak'`.

New exports: `normalizeConfig(config)` (resolves defaults without rewriting the stored config; throws `RangeError` on values outside the documented domain), `setFinalSet(state, rule)` (mid-match deciding-set change), types `FinalSetRule` and `NormalizedConfig`. Configs without the new fields, and `MatchState` JSON persisted by 1.2.0, behave byte-identically. `MatchConfig['sets']` widens to `1 | 3 | 5`, so exhaustive switches over it need a `1` case.
