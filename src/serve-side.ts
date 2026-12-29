import { pointsMatchRules } from "./rules.js";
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
  const pointsRules = pointsMatch ? pointsMatchRules(config) : null;
  if (pointsMatch && pointsRules) {
    const inTurn = (pointsMatch.A + pointsMatch.B) % pointsRules.serveChange;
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
