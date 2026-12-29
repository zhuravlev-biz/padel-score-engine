export { TEAM } from "./types.js";
export type {
  Team,
  ScoringMode,
  GamePoint,
  MatchConfig,
  FinalSetRule,
  NormalizedConfig,
  PointsEndRule,
  PointsMatchConfig,
  PointsMatchState,
  TeamScore,
  Score,
  MatchPhase,
  TieBreakState,
  GameDeuceState,
  MatchState,
} from "./types.js";

export { createMatch } from "./match.js";
export { scorePoint, setFinalSet, setScoringMode, setSuperTieBreak } from "./scoring.js";
export { normalizeConfig } from "./rules.js";
export { undoLastPoint } from "./undo.js";
export { formatAnnouncement } from "./announce.js";
export { getServingSide } from "./serve-side.js";
export type { ServingSide } from "./serve-side.js";
