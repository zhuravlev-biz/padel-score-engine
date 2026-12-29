import { DEFAULT_SERVE_CHANGE, isPointsMatch } from "./rules.js";
import type { GamePoint, MatchState } from "./types.js";

export type ServingSide = "right" | "left";

const POINT_VALUE: Record<GamePoint, number> = {
  "0": 0,
  "15": 1,
  "30": 2,
  "40": 3,
  AD: 4,
};

export function getServingSide({
  phase,
  tieBreak,
  score,
  pointsMatch,
  config,
}: Readonly<MatchState>): ServingSide {
  if (phase === "finished") return "right";

  // Points match: every serve turn starts from the right, then sides alternate.
  // This is called while rendering, so it never validates: an unusable
  // `serveChange` falls back to the default instead of throwing.
  if (pointsMatch && isPointsMatch(config)) {
    const { serveChange } = config.pointsMatch;
    const turn =
      Number.isInteger(serveChange) && Number(serveChange) >= 1
        ? Number(serveChange)
        : DEFAULT_SERVE_CHANGE;
    const inTurn = (pointsMatch.A + pointsMatch.B) % turn;
    return inTurn % 2 === 0 ? "right" : "left";
  }

  if (tieBreak) {
    const total = tieBreak.A + tieBreak.B;
    return total % 2 === 0 ? "right" : "left";
  }

  const {
    A: { points: a },
    B: { points: b },
  } = score;

  if (a === "40" && b === "40") return "right";
  if (a === "AD" || b === "AD") return "left";

  const total = POINT_VALUE[a] + POINT_VALUE[b];
  return total % 2 === 0 ? "right" : "left";
}
