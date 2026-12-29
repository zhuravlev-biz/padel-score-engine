# padel-score-engine

Zero-dependency, pure TypeScript padel/tennis scoring engine.

Used in [PadelRef](https://padelref.live), a padel scoreboard app for Android, iPhone and Apple Watch.

Author: [Alexey Zhuravlev](https://www.zhuravlev.biz/en).

## Features

- Padel scoring rules (0, 15, 30, 40, game, set, match)
- **Star Point mode** (FIP 2026) — advantage up to 2×, then sudden-death
- Golden Point mode (default for padel)
- Advantage/Deuce mode (tennis-style)
- Tie-break (7 points, 2-point lead; 10-point final-set tie-break; Fast4-style 5-point tie-break)
- Super / match tie-break (10 or 7 points, 2-point lead, played instead of the final set)
- Configurable sets (best of 1, 3 or 5), games per set (4, 6, 8), tie-break score or advantage sets
- Tennis formats: Grand Slam final set, advantage final set, pro set, ITF short sets, Fast4
- Points match: the fixed-points rally format of Americano / Mexicano socials (race to N, or play N rallies)
- Undo with snapshot-based history
- Serve rotation tracking
- Announcement string generation ("Fifteen — Love")
- `formatAnnouncement` helper with optional serving info
- Serving side indicator (right/left court)
- Configurable first server
- Immutable state transitions

## Scoring Modes

| Mode | Deuce behaviour |
| --- | --- |
| `goldenPoint` | At 40-40 the next point wins the game (default for padel). |
| `advantage` | Traditional advantage/deuce — can repeat indefinitely (tennis-style). |
| `starPoint` | Up to **two** advantage attempts; if both are lost back to deuce, the next point is a **sudden-death Star Point** that decides the game. |

### Star Point — How it works (FIP 2026)

Approved unanimously by the FIP General Assembly on 28 November 2025, the Star Point rule is applied in **Premier Padel, CUPRA FIP Tour, FIP Promises, and FIP Beyond** starting from the 2026 season.

When a regular game (not a tie-break) reaches deuce (40-40):

1. **First advantage** — Normal advantage rules. Win the next point → win the game. Lose → back to 40-40.
2. **Second advantage** — Same as above. Win → game. Lose → Star Point is armed.
3. **Star Point** — A single decisive point: whoever wins this point wins the game. No advantage is awarded.

This caps the maximum number of points in any deuce game, improving player welfare and broadcast predictability while preserving the spirit of advantage play.

> **Note:** Star Point applies only to regular games. Tie-breaks and super tie-breaks are unaffected and continue to use standard 2-point-lead rules.

## Rules

See [RULES.md](RULES.md) for the full scoring rules implemented by this engine, including links to the official [FIP Rules of Padel (2026)](https://www.padelfip.com/wp-content/uploads/2025/12/FIP_Rules-of-Padel-1.pdf).

## Install

```bash
npm install padel-score-engine
```

## Quick Start

```ts
import { createMatch, scorePoint, undoLastPoint, formatAnnouncement, getServingSide } from 'padel-score-engine';

// Create a match (golden point is the default padel mode)
const match = createMatch({
  sets: 3,
  scoringMode: 'goldenPoint',
  superTieBreak: true,
});

// Score points — each call returns a new immutable state
let state = scorePoint(match, 'A');
console.log(state.score.A.points); // '15'
console.log(state.announce);       // 'Fifteen — Love'
console.log(formatAnnouncement(state, { includeServing: true }));
// 'Fifteen — Love (Team A serving)'
console.log(getServingSide(state));  // 'left'

state = scorePoint(state, 'A');
console.log(state.score.A.points); // '30'

// Undo the last point
const previous = undoLastPoint(state);
console.log(previous.score.A.points); // '15'
```

## Examples

### Golden Point (default padel)

At 40-40 the next point wins the game — no advantage.

```ts
const match = createMatch({ sets: 3, scoringMode: 'goldenPoint', superTieBreak: true });

// Score to 40-40
let s = match;
for (const team of ['A', 'A', 'A', 'B', 'B', 'B'] as const) {
  s = scorePoint(s, team);
}
console.log(s.score.A.points, s.score.B.points); // '40' '40'
console.log(s.announce); // 'Deuce'

// Next point decides the game
s = scorePoint(s, 'B');
console.log(s.score.B.games); // 1
console.log(s.announce);      // 'Game B'
```

### Star Point (FIP 2026)

Up to two advantage attempts; if both are lost, the next deuce point is sudden-death.

```ts
const match = createMatch({ sets: 3, scoringMode: 'starPoint', superTieBreak: true });

// Score to 40-40
let s = match;
for (const team of ['A', 'A', 'A', 'B', 'B', 'B'] as const) {
  s = scorePoint(s, team);
}

// 1st advantage attempt — A gets AD, then B breaks it back to deuce
s = scorePoint(s, 'A'); // AD A
s = scorePoint(s, 'B'); // Deuce (failedAdvantageResets → 1)

// 2nd advantage attempt — B gets AD, then A breaks it back to deuce
s = scorePoint(s, 'B'); // AD B
s = scorePoint(s, 'A'); // Deuce (failedAdvantageResets → 2)

// Star Point — next point at deuce wins immediately (no AD awarded)
s = scorePoint(s, 'A');
console.log(s.score.A.games); // 1
console.log(s.announce);      // 'Game A'
```

### Advantage Mode (tennis-style)

Traditional advantage/deuce that can repeat indefinitely.

```ts
const match = createMatch({ sets: 3, scoringMode: 'advantage', superTieBreak: true });

let s = match;
for (const team of ['A', 'A', 'A', 'B', 'B', 'B'] as const) {
  s = scorePoint(s, team);
}

s = scorePoint(s, 'A'); // Advantage A
console.log(s.score.A.points); // 'AD'

s = scorePoint(s, 'B'); // Back to deuce
console.log(s.announce); // 'Deuce'

// Can repeat indefinitely...
s = scorePoint(s, 'B'); // Advantage B
s = scorePoint(s, 'B'); // Game B
console.log(s.score.B.games); // 1
```

### Custom Team Names

```ts
const match = createMatch({
  sets: 3,
  scoringMode: 'goldenPoint',
  superTieBreak: true,
  teamNames: { A: 'Lebron & Galan', B: 'Coello & Tapia' },
});

let s = scorePoint(match, 'A');
console.log(s.announce); // 'Fifteen — Love'

// Win a game
for (let i = 0; i < 3; i++) s = scorePoint(s, 'A');
console.log(s.announce); // 'Game Lebron & Galan'
```

### First Server

```ts
const match = createMatch({
  sets: 3,
  scoringMode: 'goldenPoint',
  superTieBreak: true,
  firstServer: 'B',
});

console.log(match.serving); // 'B'
```

### Announcements with Serving Info

```ts
import { createMatch, scorePoint, formatAnnouncement } from 'padel-score-engine';

const match = createMatch({
  sets: 3,
  scoringMode: 'advantage',
  superTieBreak: true,
  teamNames: { A: 'Lebron & Galan', B: 'Coello & Tapia' },
});

let s = scorePoint(match, 'A');
console.log(formatAnnouncement(s)); // 'Fifteen — Love'
console.log(formatAnnouncement(s, { includeServing: true }));
// 'Fifteen — Love (Lebron & Galan serving)'
```

### Serving Side

Shows which court side the server should serve from — useful for beginners.

```ts
import { createMatch, scorePoint, getServingSide } from 'padel-score-engine';

const match = createMatch({ sets: 3, scoringMode: 'goldenPoint', superTieBreak: true });
console.log(getServingSide(match)); // 'right' (first point always from right)

let s = scorePoint(match, 'A');     // 15-0
console.log(getServingSide(s));     // 'left'

s = scorePoint(s, 'B');             // 15-15
console.log(getServingSide(s));     // 'right'
```

### Undo / History

Every `scorePoint` call stores the previous state in `history`, enabling unlimited undo.

```ts
const match = createMatch({ sets: 3, scoringMode: 'goldenPoint', superTieBreak: true });

const s1 = scorePoint(match, 'A');  // 15-0
const s2 = scorePoint(s1, 'B');     // 15-15
const s3 = scorePoint(s2, 'A');     // 30-15

// Undo back through history
const back1 = undoLastPoint(s3);    // → 15-15
const back2 = undoLastPoint(back1); // → 15-0
console.log(back2.score.A.points, back2.score.B.points); // '15' '0'
```

### Match State

The `MatchState` object gives you everything you need to render a scoreboard:

```ts
const match = createMatch({ sets: 3, scoringMode: 'goldenPoint', superTieBreak: true });
let s = scorePoint(match, 'A');

s.score.A.points;   // '15'       — current game points
s.score.A.games;     // 0          — games in current set
s.score.A.sets;      // 0          — sets won
s.score.A.setGames;  // [0]        — games won per set (array)
s.phase;             // 'inProgress' | 'tieBreak' | 'superTieBreak' | 'finished'
s.serving;           // 'A'        — which team is serving
s.winner;            // null       — set when phase is 'finished' (stays null for a drawn points match)
s.announce;          // 'Fifteen — Love' — human-readable announcement
s.pointsMatch;       // undefined  — { A, B, initialServer } in a points match only
```

## API

### `createMatch(config: MatchConfig): MatchState`

Creates a new match with the given configuration.

| Config field | Type | Description |
|---|---|---|
| `sets` | `1 \| 3 \| 5` | Best of 1, 3 or 5 sets |
| `scoringMode` | `'goldenPoint' \| 'advantage' \| 'starPoint'` | Deuce resolution mode (`goldenPoint` = tennis No-Ad) |
| `superTieBreak` | `boolean` | Legacy switch, same as `finalSet: 'matchTieBreak10'`; ignored when `finalSet` is set (pass `false` with `finalSet`). Still required so `state.config.superTieBreak` keeps its 1.x type |
| `gamesPerSet` | `4 \| 6 \| 8` | Optional. Games to win a set, 2-game margin (default `6`) |
| `tieBreakAt` | `number \| null` | Optional. Games-all score that starts a tie-break (default `gamesPerSet`); `null` = advantage sets |
| `tieBreakTo` | `5 \| 7 \| 10` | Optional. Tie-break length (default `7`). `5` = Fast4-style short tie-break: first to 5, the point at 4-4 decides |
| `finalSet` | `FinalSetRule` | Optional. Deciding-set rule (see below) |
| `pointsMatch` | `PointsMatchConfig` | Optional. Makes the match a points match (see [Points match](#points-match-americano--mexicano)); the set and deuce fields above are then ignored for play |
| `teamNames` | `{ A: string; B: string }` | Optional display names |
| `firstServer` | `Team` | Optional. Which team serves first (defaults to `'A'`) |

`FinalSetRule`:

| Value | Deciding set |
|---|---|
| `'sameAsOthers'` | Like the other sets (default, unless `superTieBreak: true`) |
| `'advantage'` | No tie-break, play on until a 2-game margin |
| `'tieBreak10'` | Tie-break to 10 at `tieBreakAt`-all (6-6) - the Grand Slam rule |
| `'matchTieBreak7'` | Replaced by a 7-point match tie-break (margin 2) |
| `'matchTieBreak10'` | Replaced by a 10-point match (super) tie-break (margin 2) |

Match tie-breaks of either length report `phase: 'superTieBreak'`; `tieBreak.target` holds the
length. With `sets: 1` and a match tie-break rule the match starts directly in the match
tie-break. All new fields are optional: v1 configs, and `MatchState` JSON persisted by earlier
versions, behave exactly as before (serialised state and history are byte-identical to 1.2.0).

```ts
// Fast4: 4-game sets, tie-break at 3-3 to 5 (sudden death at 4-4), no-ad deciding point
createMatch({ sets: 3, scoringMode: 'goldenPoint', superTieBreak: false, gamesPerSet: 4, tieBreakAt: 3, tieBreakTo: 5 });

// Grand Slam: best of 5, 10-point tie-break at 6-6 in the fifth set
createMatch({ sets: 5, scoringMode: 'advantage', superTieBreak: false, finalSet: 'tieBreak10' });

// Pro set to 8 (tie-break at 8-8)
createMatch({ sets: 1, scoringMode: 'advantage', superTieBreak: false, gamesPerSet: 8 });
```

#### Points match (Americano / Mexicano)

In Americano and Mexicano socials every rally is worth one point and the match is played to a
fixed number of points. This is a social format played by house rules, not something from the
FIP Rules of Padel. Set `pointsMatch` to play it:

| `PointsMatchConfig` field | Type | Description |
|---|---|---|
| `target` | `number` | Points the match is played to. Integer, 1 to 999 (commonly 16, 21, 24, 32) |
| `end` | `'raceTo' \| 'playAll'` | Optional (default `'raceTo'`). `'raceTo'`: the first team to reach `target` wins, no margin. `'playAll'`: exactly `target` rallies are played, the higher count wins, equal counts are a draw |
| `serveChange` | `number` | Optional (default `4`, integer 1..999). The serve passes to the other team after every this many points. Clubs differ on this, so it is a setting |

```ts
// First to 21
let s = createMatch({ sets: 1, scoringMode: 'goldenPoint', superTieBreak: false, pointsMatch: { target: 21 } });
s = scorePoint(s, 'A');
s.pointsMatch; // { A: 1, B: 0, initialServer: 'A' }
s.announce;    // '1 — 0'

// 24 rallies, serve changes every 4 points; 12-12 is a draw
createMatch({
  sets: 1,
  scoringMode: 'goldenPoint',
  superTieBreak: false,
  pointsMatch: { target: 24, end: 'playAll', serveChange: 4 },
});
```

What a points match looks like in `MatchState`:

- The counts are in `state.pointsMatch` (`{ A, B, initialServer }`). The field exists only in a
  points match; a set-based match does not have it. To tell the two apart, check
  `state.pointsMatch`: config and state always agree in a state the engine produced, and
  `scorePoint` throws on one where they do not (a points-match config without counts, or counts
  without a points-match config), or where a count is not a non-negative integer.
- `phase` is `'inProgress'` during play and `'finished'` at the end. `score`, `tieBreak` and
  `gameDeuceState` keep their initial values (`sets`, `scoringMode` and `superTieBreak` are
  still required by the type and validated, but not used).
- `winner` is the winning team, or `null` when a `'playAll'` match ends level. So in a points
  match `phase === 'finished'` does not imply a non-null `winner`.
- `serving` changes every `serveChange` points starting with `firstServer`; `getServingSide`
  returns `'right'` for the first point of each serve turn and alternates from there. It never
  throws: an unusable `serveChange` in a stored config falls back to 4.
- `announce` is `'<server> — <receiver>'` during play, then `'Match <team>'` or `'Match drawn'`.
- `undoLastPoint` works as usual. `setScoringMode`, `setFinalSet` and `setSuperTieBreak` are
  no-ops.

### `normalizeConfig(config: MatchConfig): NormalizedConfig`

Resolves every default: `{ sets, setsToWin, scoringMode, gamesPerSet, tieBreakAt, tieBreakTo, finalSet, firstServer, pointsMatch }`. `pointsMatch` is `{ target, end, serveChange }` for a points match and `null` otherwise; invalid points-match values throw `RangeError` too. Pure - the engine uses it wherever it reads a rule and never writes the result back into the stored `config`. Throws `RangeError` on a value outside the documented domain (`sets`, `gamesPerSet`, `tieBreakTo`, `finalSet` from untyped JSON) and when `tieBreakAt` is neither `null` nor an integer `>= gamesPerSet - 1` (a lower value would end a set with fewer than `gamesPerSet` games). `createMatch` and `scorePoint` call it, so an invalid config fails at creation.

### `scorePoint(state: MatchState, team: Team): MatchState`

Scores a point for the given team. Returns a new `MatchState` (never mutates). Throws if the match is already finished. In a points match it adds one to the team's count in `state.pointsMatch`.

### `undoLastPoint(state: MatchState): MatchState`

Returns the previous state from history. Throws if there is no history.

### `setSuperTieBreak(state: MatchState, enabled: boolean): MatchState`

Flips `config.superTieBreak` on a live match — for a mid-match "skip the final set" decision. When the decider has not effectively started, the phase converts too: a pristine final set (or a pristine final-set tie-break) becomes a 10-point super tie-break on enable, and a pristine super tie-break reverts to a full final set (or a regular tie-break at 6-6) on disable. Otherwise only the flag changes and the next set boundary applies it. No-op on finished matches; not undoable on its own (no history snapshot).

On a config that sets `finalSet`, it delegates to `setFinalSet` (`true` → `'matchTieBreak10'`, `false` → `'sameAsOthers'` when the current rule is a match tie-break, otherwise a no-op).

### `setFinalSet(state: MatchState, rule: FinalSetRule): MatchState`

Changes the deciding-set rule on a live match. The legacy `superTieBreak` flag is kept equal to `rule === 'matchTieBreak10'`. If the decider has not effectively started the phase converts: a pristine final set becomes a match tie-break, a pristine match tie-break is re-targeted or reopened as a full set, and a pristine final-set tie-break at games-all takes the new form (or disappears for `'advantage'`). Otherwise only the config changes. No-op on finished matches or when the effective rule already matches; not undoable on its own.

### `setScoringMode(state: MatchState, mode: ScoringMode): MatchState`

Flips `config.scoringMode` on a live match — for a mid-match "let's play advantage from here" decision. `scorePoint` reads the mode afresh on every call, so the new rules apply from the next point; the current points stand. `gameDeuceState` is reset to what `createMatch` would produce for the new mode (star point starts its failed-advantage counter at zero, the other modes carry none), so a switch mid-game behaves like a fresh game under the new mode. No-op on finished matches; not undoable on its own (no history snapshot).

### `formatAnnouncement(state: MatchState, options?: { includeServing?: boolean }): string | null`

Returns the announcement string from state. When `includeServing` is `true`, appends `"(X serving)"` using team names if configured.

### `getServingSide(state: MatchState): ServingSide`

Returns `'right'` or `'left'` indicating which court side the server should serve from. Derived from the current score: even total points → right (deuce side), odd → left (advantage side). Works for regular games and tie-breaks. In a points match the first point of each serve turn is from the right and the sides alternate within the turn.

### Types

All types are exported: `Team`, `ScoringMode`, `GamePoint`, `MatchConfig`, `FinalSetRule`, `PointsMatchConfig`, `PointsEndRule`, `NormalizedConfig`, `TeamScore`, `Score`, `MatchPhase`, `TieBreakState`, `GameDeuceState`, `PointsMatchState`, `MatchState`, `ServingSide`.

`Team` is `'A' | 'B'`.

## License

MIT
