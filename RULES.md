# Scoring Rules

This document describes the padel/tennis scoring rules implemented by `padel-score-engine`.

> **Official source:** [FIP Rules of Padel (PDF)](https://www.padelfip.com/wp-content/uploads/2025/12/FIP_Rules-of-Padel-1.pdf)
> published by the [International Padel Federation (FIP)](https://www.padelfip.com/).
>
> **Tennis formats:** ITF *Rules of Tennis 2026*, Rules 5-7 and Appendix VI (Alternative
> procedures and scoring methods) - short sets, match tie-breaks and the final-set tie-break
> to 10. The 5-point tie-break with a deciding point at 4-4 is the Fast4 (Tennis Australia)
> short tie-break.
>
> **Points match:** the fixed-points format of Americano / Mexicano socials is not covered by
> the FIP or ITF rules. It is a social format played by house rules; see
> [Points match](#points-match-americano--mexicano-socials).
>
> Star Point announcement: [Between innovation and tradition: introducing the "Star Point"](https://www.padelfip.com/2025/12/between-innovation-and-tradition-introducing-the-star-point-the-scoring-system-that-appeals-to-everyone/) — padelfip.com, December 2025.

## Point progression

Points within a game follow the traditional sequence:

| Point | Call |
|-------|------|
| 0 | Love |
| 1 | 15 (Fifteen) |
| 2 | 30 (Thirty) |
| 3 | 40 (Forty) |

When a team at 40 wins a point and the opponent is below 40, the team wins the game.
When both teams reach 40, the game is at **deuce** and resolution depends on the scoring mode.

## Scoring modes (deuce resolution)

### Golden Point

At deuce (40-40) the next point wins the game immediately. No advantage is awarded.
This is the default mode for padel.

### Advantage

At deuce the team that wins the next point receives **advantage** (AD).

- If the team with AD wins the following point → they win the game.
- If they lose → the score returns to deuce (40-40).

This cycle repeats indefinitely until one team converts their advantage.

### Star Point (FIP 2026)

Approved unanimously by the FIP General Assembly on 28 November 2025.
Applied in Premier Padel, CUPRA FIP Tour, FIP Promises, and FIP Beyond from the 2026 season.

When a regular game reaches deuce:

1. **First advantage** — normal advantage rules apply. Win the next point → win the game. Lose → back to deuce. (`failedAdvantageResets` goes from 0 to 1.)
2. **Second advantage** — identical to the first. Win → game. Lose → back to deuce. (`failedAdvantageResets` goes from 1 to 2.)
3. **Star Point** — a single decisive sudden-death point. The winner of this point wins the game. No advantage is awarded.

The `failedAdvantageResets` counter:

- Starts at 0 at the beginning of every game.
- Increments **only** when an advantage is lost (AD → deuce transition), not when advantage is gained.
- Resets to 0 when a game is won (`winGame()`).
- **Does not apply** to tie-breaks or super tie-breaks — only regular games.

## Winning a game

When a team wins a game:

1. Winner's game count increments by 1.
2. Both teams' points reset to `"0"`.
3. `gameDeuceState` resets (star point counter back to 0).
4. Serve passes to the other team.
5. Check whether the set has been won.

## Match format

Every format option is optional; omitting all of them gives the padel default
(6-game sets, tie-break at 6-6 to 7). `normalizeConfig(config)` resolves the defaults; the
engine calls it wherever it reads a rule and never writes the result back, so a stored
`config` (including a v1 config persisted inside `MatchState`) round-trips unchanged.

| Field | Values | Default | Meaning |
|-------|--------|---------|---------|
| `sets` | `1 \| 3 \| 5` | - | Best of N; sets needed = ceil(N / 2) |
| `gamesPerSet` | `4 \| 6 \| 8` | `6` | Games needed to win a set (2-game margin) |
| `tieBreakAt` | integer `>= gamesPerSet - 1`, or `null` | `gamesPerSet` | Games-all score that starts a tie-break; `null` = advantage sets |
| `tieBreakTo` | `5 \| 7 \| 10` | `7` | Tie-break length in every set the final-set rule does not override |
| `finalSet` | see below | `superTieBreak ? "matchTieBreak10" : "sameAsOthers"` | How the deciding set is played |
| `superTieBreak` | `boolean` | required | Legacy switch ≙ `finalSet: "matchTieBreak10"`; ignored when `finalSet` is given (pass `false` with it) |

### Final-set rules

The deciding set is the one played when both teams are one set short of the match
(1-1 in best of 3, 2-2 in best of 5, and the only set in best of 1).

| `finalSet` | Deciding set |
|-----------|--------------|
| `sameAsOthers` | Like every other set (`tieBreakAt` / `tieBreakTo`) |
| `advantage` | No tie-break; play on until a 2-game margin (e.g. 9-7), whatever `tieBreakAt` says |
| `tieBreak10` | Tie-break to 10 (margin 2) at `tieBreakAt`-all, or at `gamesPerSet`-all when `tieBreakAt` is `null` (Grand Slam rule: 10 points at 6-6) |
| `matchTieBreak7` | Replaced by a match tie-break to 7 (margin 2) |
| `matchTieBreak10` | Replaced by a match tie-break to 10 (margin 2) - the classic padel super tie-break |

Match tie-breaks of either length use phase `"superTieBreak"`; `tieBreak.target` carries the
length. In best of 1 with a match tie-break rule the match *is* a lone match tie-break:
`createMatch` starts in phase `"superTieBreak"`.

### Common formats

Format fields only; every config also carries `scoringMode` and `superTieBreak: false`.

| Format | Config |
|--------|--------|
| Padel / tennis best of 3, super tie-break | `{ sets: 3, finalSet: "matchTieBreak10" }` |
| Grand Slam best of 5 | `{ sets: 5, finalSet: "tieBreak10" }` |
| Advantage final set | `{ sets: 3, finalSet: "advantage" }` |
| One set | `{ sets: 1 }` |
| Pro set | `{ sets: 1, gamesPerSet: 8 }` (tie-break at 8-8) |
| ITF short sets | `{ sets: 3, gamesPerSet: 4 }` (tie-break at 4-4), optionally `tieBreakTo: 5` |
| Fast4 | `{ sets: 3, gamesPerSet: 4, tieBreakAt: 3, tieBreakTo: 5, scoringMode: "goldenPoint" }` |

`goldenPoint` is the tennis **No-Ad** deciding point - the rule text is identical.

## Winning a set

A team wins a set when they have **≥ `gamesPerSet` games** (default 6) and lead by
**≥ 2 games** (e.g. 6-4, 7-5; 4-2 in a short set).

When both teams reach the set's tie-break score (`tieBreakAt`, default 6-6) a tie-break
begins. Advantage sets (`tieBreakAt: null`, or the deciding set under `finalSet: "advantage"`)
have no tie-break and continue until the 2-game margin.

When a set is won:

1. Winner's set count increments.
2. Final game counts are recorded in `setGames` for both teams; new set entries begin.
3. Both teams' game counts reset to 0.
4. Check whether the match has been won.
5. If the final-set rule is a match tie-break and the set score is now level going into the
   final set, the match tie-break starts immediately instead of the final set.

## Winning the match

- **Best of 1** — the only set decides the match.
- **Best of 3** — first team to win 2 sets.
- **Best of 5** — first team to win 3 sets.

## Tie-break

Entered when both teams reach the set's tie-break score (default 6 games all).

- Scored numerically: 0, 1, 2, 3, …
- Target: **7 points** (`tieBreakTo`, or 10 in a `tieBreak10` final set) with a
  **2-point lead** required. At 6-6 (or any subsequent equal score) play continues until one
  team leads by 2.
- **Short tie-break** (`tieBreakTo: 5`, Fast4): first to **5 points**; at 4-4 the
  next point decides (no 2-point lead). The engine keys this off `target === 5`.
- Star Point mode does **not** apply — standard 2-point-lead rules always govern tie-breaks.

### Serve rotation in tie-break

- The team due to serve starts the tie-break (serves point 1).
- After point 1 the serve switches. Then it switches every 2 points thereafter.
- After the tie-break ends, the team that **received** the first point of the tie-break serves the first game of the next set.

## Super tie-break (match tie-break)

Played **instead of the final set** when `finalSet` is `matchTieBreak10` / `matchTieBreak7`
(or the legacy `superTieBreak` is enabled): as soon as the set score becomes level going into
the decider (1-1 in best of 3, 2-2 in best of 5), a match tie-break starts immediately — no
final set is played.

- Target: **10 points** (or 7 for `matchTieBreak7`) with a **2-point lead** required.
- Serve rotation is identical to a regular tie-break; the team due to serve after the
  previous set starts the super tie-break.
- Winning the super tie-break wins the match (recorded as winning the deciding set 1-0).
- If a match tie-break rule is switched on mid-match (`setSuperTieBreak` / `setFinalSet`),
  after the final set has already started as a full set, that set continues and the match
  tie-break is played at the tie-break score (6-6) in place of a regular tie-break.

## Changing the format mid-match

`setFinalSet(state, rule)` changes `config.finalSet` on a live match (and keeps the legacy
`superTieBreak` flag equal to `rule === "matchTieBreak10"`). If the decider has
not effectively started the phase converts: a pristine final set becomes a match tie-break; a
pristine match tie-break is re-targeted or reopened as a full set; a pristine final-set
tie-break at games-all takes the new rule's form (including no tie-break for `advantage`).
Otherwise only the config changes. `setSuperTieBreak` keeps its v1 behaviour on configs
without `finalSet`, and on configs with `finalSet` delegates to `setFinalSet`
(`true` → `matchTieBreak10`, `false` → `sameAsOthers` if the current rule is a match
tie-break). Neither pushes a history snapshot.

## Serve rotation (regular games)

The serving team alternates after every game. Team A serves the first game of the match.

## Announcements

Point scores are announced using the server's score first:

| Score | Call |
|-------|------|
| 0-0 | "Love all" |
| 15-0 | "Fifteen — Love" |
| 15-15 | "Fifteen all" |
| 30-30 | "Thirty all" |
| 40-40 | "Deuce" |
| AD (server) | "Advantage in" or "Advantage {server name}" |
| AD (receiver) | "Advantage out" or "Advantage {receiver name}" |
| Game won | "Game {winner}" |
| Set won | "Set {winner}" |
| Match won | "Match {winner}" |

During tie-breaks, scores are announced numerically: `"{server points} — {receiver points}"`.

## Points match (Americano / Mexicano socials)

> This format is **not** in the FIP Rules of Padel or in any federation rulebook. It is a
> popular social format, played by house rules that differ from club to club; the engine
> implements the common variants and leaves the rest as settings.

In Americano and Mexicano socials a match is not played in games and sets: every rally is
worth **one point** and the match is played to a fixed number of points. Set
`config.pointsMatch` to play it:

| Field | Values | Default | Meaning |
|-------|--------|---------|---------|
| `target` | integer `1..999` | - | Points the match is played to (commonly 16, 21, 24 or 32) |
| `end` | `"raceTo" \| "playAll"` | `"raceTo"` | How the match ends, see below |
| `serveChange` | integer 1..999 | `4` | The serve passes to the other team after every this many points |

`sets`, `scoringMode`, `superTieBreak` and the set / tie-break fields are still required by
type and still validated by `normalizeConfig`, but they are ignored for play. `firstServer`
and `teamNames` apply as usual.

### Ending the match

| `end` | Rule |
|-------|------|
| `raceTo` | The first team to reach `target` points wins. No margin: at 20-20 in a match to 21 the next rally decides. |
| `playAll` | Exactly `target` rallies are played, so the two counts always add up to `target` (e.g. 14-10 in a match of 24). The higher count wins. With an even `target` the counts can be equal: the match is then **drawn**. |

### State

- The counts live in `state.pointsMatch` (`{ A, B, initialServer }`), which exists only in a
  points match. A set-based match has no such field, so state persisted by earlier versions
  is unaffected.
- `phase` is `"inProgress"` while playing and `"finished"` at the end. There is no dedicated
  phase.
- `score` (points / games / sets) stays at its initial zeros, `tieBreak` stays `null` and
  `gameDeuceState` is `undefined` for the whole match.
- `winner` is the winning team, or `null` on a finished match that was drawn. A draw is the
  only case where `phase === "finished"` and `winner === null`.
- `scorePoint` pushes a history snapshot per rally, so `undoLastPoint` works as in any other
  match, including across a serve change and back out of the finished state.
- `setScoringMode`, `setFinalSet` and `setSuperTieBreak` are no-ops (same reference).

### Serve

There is no established convention for when the serve changes in a points match (clubs use
every 4 points, every 2, or some other count), which is why `serveChange` is a setting.

- `firstServer` (default A) serves the first `serveChange` points, then the other team serves
  `serveChange` points, and so on. After `n` points the server of the next point is the first
  server when `floor(n / serveChange)` is even. Who wins the rallies does not matter.
- `state.serving` is that server. On a finished match it holds the team that would have
  served the next point.
- Serving side (`getServingSide`): the first point of every serve turn is served from the
  right and the sides then alternate, i.e. right when `(n % serveChange)` is even. With an odd
  `serveChange` two consecutive points (the last of one turn, the first of the next) are both
  served from the right.

The engine tracks the serving *team* only. Which player of the pair serves, and how partners
rotate between matches of the social, is outside its scope.

### Announcements

| Situation | Call |
|-----------|------|
| During play | `"{server points} — {receiver points}"`, using the server of the next point |
| Match won | `"Match {winner}"` |
| Match drawn | `"Match drawn"` |

## Test cases

### Match creation (`match.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 1.1 | Create golden point match | All scores zero, phase `inProgress`, serving `teamA`, no tie-break, no winner, empty history, `gameDeuceState` is `undefined` |
| 1.2 | Create star point match | `gameDeuceState` is `{ failedAdvantageResets: 0 }` |
| 1.3 | Create advantage match | `gameDeuceState` is `undefined` |
| 1.4 | Create best-of-5 match | `config.sets === 5` |
| 1.5 | Preserve team names | `config.teamNames` stored correctly |

### Regular game scoring (`scoring.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 2.1 | Score one point from love | Points go `"0"` → `"15"` |
| 2.2 | Point progression 0→15→30→40 | Three points advance correctly |
| 2.3 | Win game with 4 straight points | Winner's games +1, points reset to `"0"`, serve toggles |
| 2.4 | State immutability | Original state unchanged after `scorePoint` |
| 2.5 | Score on finished match | Throws error |
| 2.6 | History grows by 1 per point | `history.length` increments |

### Golden point deuce (`scoring.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 3.1 | At 40-40 scoring team wins game | No AD, game ends immediately |
| 3.2 | Either team can win at deuce | Both teams produce correct results |

### Advantage deuce (`scoring.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 4.1 | At 40-40 scorer gets AD | Points show `"AD"` / `"40"` |
| 4.2 | AD holder wins next point | Game won |
| 4.3 | Non-AD team wins | Both return to `"40"` |
| 4.4 | Multiple deuce cycles resolve | Infinite loop eventually resolves |

### Star point deuce (`scoring.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 5.1 | Win before deuce (4 straight) | `failedAdvantageResets` stays 0, resets on new game |
| 5.2 | First advantage converts | AD → win, counter was 0, resets to 0 |
| 5.3 | First advantage lost, second converts | AD→deuce (failed=1), AD→win |
| 5.4 | Star Point triggers after 2 failed advantages | AD→deuce (1), AD→deuce (2), next deuce point wins |
| 5.5 | After failed=2 no AD awarded | Scoring team wins game directly at 40-40 |
| 5.6 | Counter increments only on AD→deuce | Gaining AD does not change counter |
| 5.7 | Counter resets on game won | Next game starts with `failedAdvantageResets: 0` |
| 5.8 | Both teams can trigger star point | Either team can cycle and win sudden-death |

### Set scoring (`scoring.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 6.1 | Win set 6-0 | Winner's `sets` +1, games reset, `setGames` updated |
| 6.2 | Win set 7-5 | Set won after 5-5 → 7-5 |
| 6.3 | At 6-6 tie-break starts | `phase` → `"tieBreak"`, target 7 |
| 6.4 | Win match best of 3 | `phase` → `"finished"`, `winner` set |
| 6.5 | `setGames` tracks all sets | Correct game counts after multiple sets |

### Tie-break (`tiebreak.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 7.1 | Tie-break initializes 0-0 target 7 | Correct `TieBreakState` |
| 7.2 | Win tie-break 7-0 | Set won, `tieBreak` reset to `null` |
| 7.3 | Win tie-break 7-5 | 2-point lead required |
| 7.4 | 7-6 does not win | Tie-break continues |
| 7.5 | Extended tie-break (e.g. 9-7) | Correct resolution |
| 7.6 | Star point ignored in tie-break | No `gameDeuceState` interaction |
| 7.7 | Non-final set returns to `inProgress` | Match continues |

### Super tie-break (`tiebreak.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 8.1 | Sets level entering the decider with super tie-break | `phase` = `"superTieBreak"`, target 10 — replaces the final set |
| 8.2 | Decider reached via a set won in a regular tie-break | Super tie-break starts, correct initial server |
| 8.3 | Sets level without super tie-break | Full final set played (`phase` = `"inProgress"`) |
| 8.4 | Final set 6-6 without super tie-break | `phase` = `"tieBreak"`, target 7 |
| 8.5 | Enabled mid-decider, final set reaches 6-6 | `phase` = `"superTieBreak"`, target 10 |
| 8.6 | Win super tie-break 10-8 | Match won |
| 8.7 | Extended super tie-break (12-10) | Correct resolution |
| 8.8 | Best-of-5 with sets 2-2 | Super tie-break replaces the 5th set |

### Serve rotation (`serve.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 9.1 | Serve alternates every game | After game 1 (teamA), server is teamB |
| 9.2 | Tie-break serve pattern | Point 0: initial, then switch after 1, every 2 after |
| 9.3 | After tie-break correct server | Receiver of first TB point serves next set |

### Announcements (`scoring.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 10.1 | Love all | `"Love all"` |
| 10.2 | Fifteen — Love | `"Fifteen — Love"` |
| 10.3 | Thirty all | `"Thirty all"` |
| 10.4 | Deuce | `"Deuce"` |
| 10.5 | AD for server | `"Advantage {name}"` |
| 10.6 | AD for receiver | `"Advantage {name}"` |
| 10.7 | Game won | `"Game {team}"` |
| 10.8 | Tie-break numeric | `"1 — 0"` etc. |
| 10.9 | Team names in announcements | Uses provided names |

### Undo (`undo.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 11.1 | Undo returns previous state | Matches pre-`scorePoint` state |
| 11.2 | Undo on empty history throws | Error |
| 11.3 | Undo reverts `failedAdvantageResets` | Counter restored |
| 11.4 | Undo reverts tie-break points | Score decremented |
| 11.5 | Multiple sequential undos | Can undo back to initial state |

### Match formats (`formats.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 13.1 | `normalizeConfig` | v1 defaults; `superTieBreak` → `matchTieBreak10`; `finalSet` wins; `tieBreakAt` default / `null`; invalid values and `tieBreakAt < gamesPerSet - 1` throw; stored config never rewritten |
| 13.2 | Best of 1 | One set wins the match; 7-6 via tie-break; lone match tie-break from `createMatch` |
| 13.3 | `finalSet: advantage` | Earlier sets tie-break at 6-6; final set plays on to 9-7 / 10-8 |
| 13.4 | `finalSet: tieBreak10` | 7-point tie-breaks before; final set 6-6 → tie-break to 10, margin 2; with `tieBreakAt: null` at `gamesPerSet`-all |
| 13.5 | `finalSet: matchTieBreak7` | Decider replaced by a 7-point match tie-break, margin 2 |
| 13.6 | Fast4 | 4-2 set; golden point; tie-break at 3-3 to 5, 4-4 → next point wins; 1-2-2 serve and side parity; first receiver serves the next set |
| 13.7 | Short sets | 4-3 continues, 5-3 wins; tie-break at 4-4 to 7 or to 5 |
| 13.8 | Pro set | No tie-break at 6-6 / 7-7; 8-6 wins; tie-break at 8-8 → 9-8 |
| 13.9 | `tieBreakAt: null` | Every set plays on until a 2-game margin |
| 13.10 | Best of 5 + `matchTieBreak10` | 7-point tie-breaks in sets 1-4; 2-2 → 10-point match tie-break; identical to legacy |
| 13.11 | Undo | Across tie-break start, 5-point deciding point, match tie-break start / finish, advantage final-set finish |
| 13.12 | Legacy equivalence | `superTieBreak: true` ≡ `finalSet: matchTieBreak10` on random rallies; `sameAsOthers` ≡ `false`; both given → `finalSet` wins |
| 13.13 | v1 persisted state | JSON state without new fields continues identically; config bytes unchanged |
| 13.14 | Tie-break mechanics | Target 5 wins 5-4; 7 and 10 need margin 2; side parity through a 10-point tie-break |
| 13.15 | `setFinalSet` / `setSuperTieBreak` | Phase conversions, re-targeting, no-ops, legacy flag sync, delegation |

### Points match (`points-match.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 14.1 | Config | Defaults (`raceTo`, `serveChange: 4`); target bounds 1 and 999; invalid `target` / `serveChange` / `end` throw `RangeError`; set fields still validated; JSON `null` = absent; stored config never rewritten |
| 14.2 | Set-based guard | No `pointsMatch` in config → no `pointsMatch` in state or history, `normalizeConfig(...).pointsMatch === null`, 1.3 state shape |
| 14.3 | Creation | Counts 0-0, phase `inProgress`, `tieBreak` null, no deuce state even for star point, best-of-1 match tie-break rule ignored, `firstServer` |
| 14.4 | `raceTo` | First to target wins without a margin; target 1; total reaching the target does not finish; `score` untouched; scoring after the finish throws |
| 14.5 | `playAll` | Exactly `target` rallies; higher count wins even after losing the last rally; even-target draw (`winner: null`); odd target; target 1 |
| 14.6 | Serve rotation | `serveChange` 1, 2, 4, one that does not divide the target, one above the target; `firstServer: B`; independent of rally winners |
| 14.7 | Serving side | Right-left within a turn, restart from the right every turn, right when finished |
| 14.8 | Announcements | Server count first with the next server; `"Match {winner}"` with default labels and team names; `"Match drawn"`; `formatAnnouncement` serving suffix |
| 14.9 | Undo | Previous counts; across a serve change; out of a finished match and out of a draw; back to the start |
| 14.10 | Persistence | Mid-match state survives a JSON round-trip and continues identically; serialised shape; config without counts in the state throws |
| 14.11 | Live-config helpers | `setScoringMode` / `setFinalSet` / `setSuperTieBreak` return the same reference |
| 14.12 | Mismatched and malformed states | `raceTo` decided from the counts when they already passed the target; non-integer or negative counts throw; counts on a set-based config throw; `getServingSide` never throws; a literal 1.3.0 state plays on by set rules |

### Integration (`scoring.test.ts`)

| # | Scenario | Expected |
|---|----------|----------|
| 12.1 | Complete 6-0 6-0 match | 48 points, match finished |
| 12.2 | Match with super tie-break decider | Super TB replaces the 3rd set, match resolved |
| 12.3 | Star point game with all three stages | Sudden-death resolves correctly |
