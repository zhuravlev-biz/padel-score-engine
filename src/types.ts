export const TEAM = Object.freeze({ A: "A", B: "B" } as const);

export type Team = (typeof TEAM)[keyof typeof TEAM];

export type ScoringMode = "goldenPoint" | "advantage" | "starPoint";

export type GamePoint = "0" | "15" | "30" | "40" | "AD";

/**
 * How the deciding set is played.
 *
 * - `sameAsOthers` - like every other set (`tieBreakAt` / `tieBreakTo`).
 * - `advantage` - no tie-break; play on until a 2-game margin.
 * - `tieBreak10` - tie-break at `tieBreakAt` (or `gamesPerSet` for advantage sets) to 10.
 * - `matchTieBreak7` / `matchTieBreak10` - the deciding set is replaced by a match
 *   tie-break to 7 / 10 (margin 2), reported as phase `superTieBreak`.
 */
export type FinalSetRule =
  | "sameAsOthers"
  | "advantage"
  | "tieBreak10"
  | "matchTieBreak7"
  | "matchTieBreak10";

/**
 * How a points match ends.
 *
 * - `raceTo` - the first team to reach `target` points wins (no margin).
 * - `playAll` - exactly `target` rallies are played; the higher count wins and
 *   equal counts are a draw.
 */
export type PointsEndRule = "raceTo" | "playAll";

/**
 * Fixed-points rally format of Americano / Mexicano socials: every rally is
 * worth one point and the match is played to a fixed number.
 */
export interface PointsMatchConfig {
  /** Points the match is played to. Integer, 1..999. Common: 16, 21, 24, 32. */
  target: number;
  /**
   * `raceTo`: first team to reach `target` wins (no margin). `playAll`: exactly
   * `target` rallies are played; higher count wins; equal counts = draw.
   * Default `raceTo`.
   */
  end?: PointsEndRule;
  /** The serve passes to the other team after every this many points. Integer >= 1. Default 4. */
  serveChange?: number;
}

export interface MatchConfig {
  sets: 1 | 3 | 5;
  scoringMode: ScoringMode;
  /**
   * Legacy switch, equivalent to `finalSet: "matchTieBreak10"`. Ignored when `finalSet` is set.
   * Stays required so that `MatchState.config.superTieBreak` keeps its 1.x type (`boolean`)
   * for code that reads it; pass `false` alongside `finalSet` for the new formats.
   */
  superTieBreak: boolean;
  /** Games needed to win a set (with a 2-game margin). Default 6. */
  gamesPerSet?: 4 | 6 | 8;
  /** Games-all score that starts a tie-break. Default `gamesPerSet`; `null` = advantage sets. */
  tieBreakAt?: number | null;
  /** Tie-break length. Default 7. `5` is the Fast4 short tie-break: first to 5, no margin. */
  tieBreakTo?: 5 | 7 | 10;
  /** Deciding-set rule. Default `superTieBreak ? "matchTieBreak10" : "sameAsOthers"`. */
  finalSet?: FinalSetRule;
  /**
   * Makes the match a points match: rallies are counted in `MatchState.pointsMatch`
   * and there are no games, sets or tie-breaks. `sets`, `scoringMode`,
   * `superTieBreak` and the set / tie-break fields stay required by type and are
   * still validated, but are ignored for play. `firstServer` and `teamNames` apply.
   */
  pointsMatch?: PointsMatchConfig;
  teamNames?: { A: string; B: string };
  firstServer?: Team;
}

/** `MatchConfig` with every default resolved. Produced by `normalizeConfig`. */
export interface NormalizedConfig {
  sets: 1 | 3 | 5;
  setsToWin: 1 | 2 | 3;
  scoringMode: ScoringMode;
  gamesPerSet: 4 | 6 | 8;
  tieBreakAt: number | null;
  tieBreakTo: 5 | 7 | 10;
  finalSet: FinalSetRule;
  firstServer: Team;
  /** Points-match rules with defaults resolved; `null` when the match is not a points match. */
  pointsMatch: Required<PointsMatchConfig> | null;
}

export interface TeamScore {
  points: GamePoint;
  games: number;
  sets: number;
  setGames: number[];
}

export interface Score {
  A: TeamScore;
  B: TeamScore;
}

export type MatchPhase = "inProgress" | "tieBreak" | "superTieBreak" | "finished";

export interface TieBreakState {
  A: number;
  B: number;
  target: number; // 5, 7 or 10; 5 = first to 5 with a deciding point at 4-4
  initialServer: Team;
}

/** Rally counts of a points match. `initialServer` served the first point. */
export interface PointsMatchState {
  A: number;
  B: number;
  initialServer: Team;
}

export interface GameDeuceState {
  failedAdvantageResets: 0 | 1 | 2;
}

export interface MatchState {
  config: MatchConfig;
  score: Score;
  phase: MatchPhase;
  serving: Team;
  tieBreak: TieBreakState | null;
  gameDeuceState: GameDeuceState | undefined;
  winner: Team | null;
  announce: string | null;
  history: MatchState[];
  /**
   * Present only in a points match (`config.pointsMatch`), where it holds the
   * score: `score` stays at its initial zeros, `tieBreak` stays `null` and
   * `winner` is `null` on a finished match that was drawn.
   */
  pointsMatch?: PointsMatchState;
}
