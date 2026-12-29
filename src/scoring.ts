import {
  initialDeuceState,
  isFinalSet,
  matchTieBreakTarget,
  normalizeConfig,
  pointsMatchRules,
  setTieBreakRule,
} from "./rules.js";
import { opponent, pointsMatchServer, tieBreakServer, toggleServe } from "./serve.js";
import { initTieBreak, scoreTieBreakPoint } from "./tiebreak.js";
import type {
  GamePoint,
  MatchState,
  PointsMatchConfig,
  PointsMatchState,
  Score,
  Team,
  TeamScore,
} from "./types.js";

export { setFinalSet, setScoringMode, setSuperTieBreak } from "./live-config.js";

const NEXT_POINT: Record<string, GamePoint> = {
  "0": "15",
  "15": "30",
  "30": "40",
};

const POINT_NAME: Record<GamePoint, string> = {
  "0": "Love",
  "15": "Fifteen",
  "30": "Thirty",
  "40": "Forty",
  AD: "AD",
};

function pointName(p: GamePoint): string {
  return POINT_NAME[p];
}

function teamLabel(state: Readonly<MatchState>, team: Team): string {
  return state.config.teamNames?.[team] ?? `Team ${team}`;
}

function announcePoint(state: Readonly<MatchState>): string {
  const server = state.serving;
  const receiver = opponent(server);
  const serverPoints = state.score[server].points;
  const receiverPoints = state.score[receiver].points;

  if (serverPoints === "AD") return `Advantage ${teamLabel(state, server)}`;
  if (receiverPoints === "AD") return `Advantage ${teamLabel(state, receiver)}`;

  if (serverPoints !== receiverPoints)
    return `${pointName(serverPoints)} — ${pointName(receiverPoints)}`;

  return serverPoints === "40" ? "Deuce" : `${pointName(serverPoints)} all`;
}

function announceTieBreak(state: Readonly<MatchState>): string {
  const tb = state.tieBreak;
  if (!tb) return "";
  const server = state.serving;
  const receiver = opponent(server);
  return `${tb[server]} — ${tb[receiver]}`;
}

function updateTeamScore(score: Score, team: Team, update: Partial<TeamScore>): Score {
  return {
    ...score,
    [team]: { ...score[team], ...update },
  };
}

function winMatch(state: Readonly<MatchState>, team: Team): Readonly<MatchState> {
  return {
    ...state,
    phase: "finished",
    winner: team,
    announce: `Game, set and match ${teamLabel(state, team)}`,
  };
}

function winSet(state: Readonly<MatchState>, team: Team): Readonly<MatchState> {
  const rules = normalizeConfig(state.config);
  const newSets = state.score[team].sets + 1;

  const {
    A: { games: gamesA, setGames: setGamesA, sets: setsA },
    B: { games: gamesB, setGames: setGamesB, sets: setsB },
  } = state.score;

  const newScore: Score = {
    A: {
      points: "0",
      games: 0,
      sets: setsA + (team === "A" ? 1 : 0),
      setGames: [...setGamesA.slice(0, -1), gamesA, 0],
    },
    B: {
      points: "0",
      games: 0,
      sets: setsB + (team === "B" ? 1 : 0),
      setGames: [...setGamesB.slice(0, -1), gamesB, 0],
    },
  };

  const next: MatchState = {
    ...state,
    score: newScore,
    gameDeuceState: initialDeuceState(state.config),
  };

  if (newSets >= rules.setsToWin) {
    return winMatch(next, team);
  }

  const matchTarget = matchTieBreakTarget(rules.finalSet);
  if (matchTarget !== null && isFinalSet(next)) {
    return {
      ...next,
      phase: "superTieBreak",
      tieBreak: initTieBreak(matchTarget, next.serving),
      announce: `Set ${teamLabel(state, team)}`,
    };
  }

  return {
    ...next,
    announce: `Set ${teamLabel(state, team)}`,
  };
}

function checkSetWon(state: Readonly<MatchState>, team: Team): Readonly<MatchState> | null {
  const teamGames = state.score[team].games;
  const otherGames = state.score[opponent(team)].games;
  const rules = normalizeConfig(state.config);

  if (teamGames >= rules.gamesPerSet && teamGames - otherGames >= 2) {
    return winSet(state, team);
  }

  const tieBreak = setTieBreakRule(rules, isFinalSet(state));
  if (tieBreak !== null && teamGames === otherGames && teamGames >= tieBreak.at) {
    return {
      ...state,
      phase: tieBreak.phase,
      tieBreak: initTieBreak(tieBreak.target, state.serving),
      announce: null,
    };
  }

  return null;
}

function winGame(state: MatchState, team: Team): Readonly<MatchState> {
  const other = opponent(team);
  const newGames = state.score[team].games + 1;

  let newScore = updateTeamScore(state.score, team, {
    points: "0",
    games: newGames,
    setGames: [...state.score[team].setGames.slice(0, -1), newGames],
  });
  newScore = updateTeamScore(newScore, other, { points: "0" });

  const afterGame: MatchState = {
    ...state,
    score: newScore,
    serving: toggleServe(state.serving),
    gameDeuceState: initialDeuceState(state.config),
    announce: `Game ${teamLabel(state, team)}`,
  };

  const setResult = checkSetWon(afterGame, team);
  return setResult ?? afterGame;
}

function isSuddenDeath(state: MatchState): boolean {
  const mode = state.config.scoringMode;
  return (
    mode === "goldenPoint" ||
    (mode === "starPoint" && state.gameDeuceState?.failedAdvantageResets === 2)
  );
}

const NEXT_FAILED: Record<0 | 1 | 2, 0 | 1 | 2> = { 0: 1, 1: 2, 2: 2 };

function bumpFailedResets(state: MatchState): MatchState["gameDeuceState"] {
  if (state.config.scoringMode !== "starPoint") return state.gameDeuceState;
  const cur = state.gameDeuceState?.failedAdvantageResets ?? 0;
  return { failedAdvantageResets: NEXT_FAILED[cur] };
}

function scoreDeuce(state: MatchState, team: Team): Readonly<MatchState> {
  const other = opponent(team);
  const teamPoints = state.score[team].points;
  const otherPoints = state.score[other].points;

  if (teamPoints === "AD") {
    return winGame(state, team);
  }

  if (otherPoints === "AD") {
    let newScore = updateTeamScore(state.score, team, { points: "40" });
    newScore = updateTeamScore(newScore, other, { points: "40" });
    return {
      ...state,
      score: newScore,
      gameDeuceState: bumpFailedResets(state),
      announce: "Deuce",
    };
  }

  if (teamPoints === "40" && otherPoints === "40") {
    if (isSuddenDeath(state)) {
      return winGame(state, team);
    }
    const newScore = updateTeamScore(state.score, team, { points: "AD" });
    return {
      ...state,
      score: newScore,
      announce: announcePoint({ ...state, score: newScore }),
    };
  }

  throw new Error(
    `scoreDeuce called in invalid state: team=${team} teamPoints=${teamPoints} otherPoints=${otherPoints}`,
  );
}

function isDeuce(teamPoints: GamePoint, otherPoints: GamePoint): boolean {
  return (
    teamPoints === "AD" || otherPoints === "AD" || (teamPoints === "40" && otherPoints === "40")
  );
}

function scoreRegularPoint(state: MatchState, team: Team): Readonly<MatchState> {
  const teamPoints = state.score[team].points;
  const otherPoints = state.score[opponent(team)].points;

  if (teamPoints === "40" && otherPoints !== "40" && otherPoints !== "AD") {
    return winGame(state, team);
  }

  if (isDeuce(teamPoints, otherPoints)) {
    return scoreDeuce(state, team);
  }

  const nextPoint = NEXT_POINT[teamPoints];
  if (!nextPoint) return state;

  const newScore = updateTeamScore(state.score, team, { points: nextPoint });
  return {
    ...state,
    score: newScore,
    announce: announcePoint({ ...state, score: newScore }),
  };
}

function scoreTieBreak(state: MatchState, team: Team): Readonly<MatchState> {
  if (!state.tieBreak) return state;

  const tb = state.tieBreak;
  const pointsPlayed = tb.A + tb.B + 1;
  const result = scoreTieBreakPoint(tb, team);

  if (result.won && result.winner) {
    const afterTBServer = opponent(tb.initialServer);
    const winner = result.winner;
    const newGames = state.score[winner].games + 1;

    const other = opponent(winner);
    let newScore = updateTeamScore(state.score, winner, {
      points: "0",
      games: newGames,
      setGames: [...state.score[winner].setGames.slice(0, -1), newGames],
    });
    newScore = updateTeamScore(newScore, other, { points: "0" });

    const afterTB: MatchState = {
      ...state,
      score: newScore,
      tieBreak: null,
      phase: "inProgress",
      serving: afterTBServer,
      gameDeuceState: initialDeuceState(state.config),
    };

    return winSet(afterTB, winner);
  }

  const nextServer = tieBreakServer(tb.initialServer, pointsPlayed);
  const nextState: MatchState = {
    ...state,
    tieBreak: result.tieBreak,
    serving: nextServer,
    announce: announceTieBreak({ ...state, tieBreak: result.tieBreak, serving: nextServer }),
  };
  return nextState;
}

// Decided from the counts alone, never from who scored last: a state whose
// counts already passed the target (a target lowered outside the engine) ends
// on the next point with the team that is actually ahead.
function pointsMatchWinner(
  pm: Readonly<PointsMatchState>,
  rules: Readonly<Required<PointsMatchConfig>>,
): { finished: boolean; winner: Team | null } {
  if (rules.end === "raceTo") {
    if (pm.A < rules.target && pm.B < rules.target) return { finished: false, winner: null };
    if (pm.A === pm.B) return { finished: true, winner: null };
    return { finished: true, winner: pm.A > pm.B ? "A" : "B" };
  }
  if (pm.A + pm.B < rules.target) return { finished: false, winner: null };
  if (pm.A === pm.B) return { finished: true, winner: null };
  return { finished: true, winner: pm.A > pm.B ? "A" : "B" };
}

function isCount(value: unknown): boolean {
  return Number.isInteger(value) && Number(value) >= 0;
}

function scorePointsMatch(
  state: MatchState,
  team: Team,
  rules: Readonly<Required<PointsMatchConfig>>,
): Readonly<MatchState> {
  const previous = state.pointsMatch;
  if (!previous) {
    throw new Error("Points match state has no pointsMatch counts; create it with createMatch");
  }
  if (!isCount(previous.A) || !isCount(previous.B)) {
    throw new Error(
      `Points match counts must be non-negative integers, got A=${previous.A} B=${previous.B}`,
    );
  }
  const pointsMatch: PointsMatchState = { ...previous, [team]: previous[team] + 1 };
  const serving = pointsMatchServer(
    pointsMatch.initialServer,
    pointsMatch.A + pointsMatch.B,
    rules.serveChange,
  );
  const next: MatchState = { ...state, pointsMatch, serving };

  const { finished, winner } = pointsMatchWinner(pointsMatch, rules);
  if (finished) {
    return {
      ...next,
      phase: "finished",
      winner,
      announce: winner === null ? "Match drawn" : `Match ${teamLabel(state, winner)}`,
    };
  }
  return { ...next, announce: `${pointsMatch[serving]} — ${pointsMatch[opponent(serving)]}` };
}

export function scorePoint(state: MatchState, team: Team): Readonly<MatchState> {
  if (state.phase === "finished") {
    throw new Error("Match is already finished");
  }

  const withHistory: MatchState = {
    ...state,
    history: [...state.history, state],
  };

  const pointsRules = pointsMatchRules(state.config);
  if (pointsRules !== null) {
    return scorePointsMatch(withHistory, team, pointsRules);
  }
  if (state.pointsMatch) {
    throw new Error("State has pointsMatch counts but its config is not a points match");
  }

  if (withHistory.phase === "tieBreak" || withHistory.phase === "superTieBreak") {
    return scoreTieBreak(withHistory, team);
  }

  return scoreRegularPoint(withHistory, team);
}
