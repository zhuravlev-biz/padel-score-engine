import { formatAnnouncement } from "./announce.js";
import { createMatch } from "./match.js";
import { normalizeConfig } from "./rules.js";
import { scorePoint, setFinalSet, setScoringMode, setSuperTieBreak } from "./scoring.js";
import { getServingSide } from "./serve-side.js";
import { pointsMatchServer } from "./serve.js";
import type { MatchConfig, MatchState, PointsMatchConfig, Team } from "./types.js";
import { undoLastPoint } from "./undo.js";

const BASE: MatchConfig = { sets: 3, scoringMode: "goldenPoint", superTieBreak: false };

function config(pointsMatch: PointsMatchConfig, extra: Partial<MatchConfig> = {}): MatchConfig {
  return { ...BASE, ...extra, pointsMatch };
}

function points(state: MatchState, seq: string): MatchState {
  let s = state;
  for (const ch of seq) {
    const team: Team = ch === "A" ? "A" : "B";
    s = scorePoint(s, team);
  }
  return s;
}

function counts(s: MatchState): [number | undefined, number | undefined] {
  return [s.pointsMatch?.A, s.pointsMatch?.B];
}

/** Server of every point of the match, in order, while `seq` is played. */
function servers(state: MatchState, seq: string): string {
  let s = state;
  let out = "";
  for (const ch of seq) {
    out += s.serving;
    s = points(s, ch);
  }
  return out;
}

/** Serving side before every point of `seq` (R / L). */
function sides(state: MatchState, seq: string): string {
  let s = state;
  let out = "";
  for (const ch of seq) {
    out += getServingSide(s) === "right" ? "R" : "L";
    s = points(s, ch);
  }
  return out;
}

const INITIAL_SCORE = {
  A: { points: "0", games: 0, sets: 0, setGames: [0] },
  B: { points: "0", games: 0, sets: 0, setGames: [0] },
};

describe("points match: config", () => {
  it("resolves defaults", () => {
    expect(normalizeConfig(config({ target: 21 })).pointsMatch).toEqual({
      target: 21,
      end: "raceTo",
      serveChange: 4,
    });
  });

  it("keeps explicit values", () => {
    expect(
      normalizeConfig(config({ target: 24, end: "playAll", serveChange: 6 })).pointsMatch,
    ).toEqual({ target: 24, end: "playAll", serveChange: 6 });
  });

  it("accepts the target bounds", () => {
    expect(normalizeConfig(config({ target: 1 })).pointsMatch?.target).toBe(1);
    expect(normalizeConfig(config({ target: 999 })).pointsMatch?.target).toBe(999);
  });

  it("does not rewrite the stored config", () => {
    const cfg = config({ target: 16 });
    const snapshot = JSON.stringify(cfg);
    const s = points(createMatch(cfg), "ABAB");
    expect(JSON.stringify(cfg)).toBe(snapshot);
    expect(JSON.stringify(s.config)).toBe(snapshot);
  });

  it.each([0, -1, 1000, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects target %s",
    (target) => {
      expect(() => normalizeConfig(config({ target }))).toThrow(RangeError);
      expect(() => createMatch(config({ target }))).toThrow(RangeError);
    },
  );

  it.each([0, -2, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects serveChange %s",
    (serveChange) => {
      expect(() => normalizeConfig(config({ target: 16, serveChange }))).toThrow(RangeError);
    },
  );

  it("rejects untyped values", () => {
    const badEnd: MatchConfig = JSON.parse(
      '{"sets":3,"scoringMode":"goldenPoint","superTieBreak":false,"pointsMatch":{"target":16,"end":"sprint"}}',
    );
    expect(() => normalizeConfig(badEnd)).toThrow(RangeError);
    const noTarget: MatchConfig = JSON.parse(
      '{"sets":3,"scoringMode":"goldenPoint","superTieBreak":false,"pointsMatch":{}}',
    );
    expect(() => normalizeConfig(noTarget)).toThrow(RangeError);
    const stringTarget: MatchConfig = JSON.parse(
      '{"sets":3,"scoringMode":"goldenPoint","superTieBreak":false,"pointsMatch":{"target":"16"}}',
    );
    expect(() => normalizeConfig(stringTarget)).toThrow(RangeError);
  });

  it("still validates the set fields it ignores for play", () => {
    expect(() => normalizeConfig(config({ target: 16 }, { tieBreakAt: 2 }))).toThrow(RangeError);
  });

  it("treats a JSON null pointsMatch as absent", () => {
    const cfg: MatchConfig = JSON.parse(
      '{"sets":3,"scoringMode":"goldenPoint","superTieBreak":false,"pointsMatch":null}',
    );
    expect(normalizeConfig(cfg).pointsMatch).toBeNull();
    const s = scorePoint(createMatch(cfg), "A");
    expect("pointsMatch" in s).toBe(false);
    expect(s.score.A.points).toBe("15");
  });
});

describe("points match: set-based configs are untouched", () => {
  it("a config without pointsMatch has no state field and normalizes to null", () => {
    const m = createMatch(BASE);
    expect("pointsMatch" in m).toBe(false);
    expect(normalizeConfig(BASE).pointsMatch).toBeNull();
    const s = points(m, "AAAAB");
    expect("pointsMatch" in s).toBe(false);
    expect(s.history.every((h) => !("pointsMatch" in h))).toBe(true);
  });

  it("creates a set-based state with the 1.3 shape", () => {
    expect(JSON.stringify(createMatch(BASE))).toBe(
      '{"config":{"sets":3,"scoringMode":"goldenPoint","superTieBreak":false},' +
        '"score":{"A":{"points":"0","games":0,"sets":0,"setGames":[0]},' +
        '"B":{"points":"0","games":0,"sets":0,"setGames":[0]}},' +
        '"phase":"inProgress","serving":"A","tieBreak":null,"winner":null,' +
        '"announce":null,"history":[]}',
    );
  });
});

describe("points match: creation", () => {
  it("starts at 0-0 in progress with the counts in pointsMatch", () => {
    const m = createMatch(config({ target: 21 }));
    expect(m.pointsMatch).toEqual({ A: 0, B: 0, initialServer: "A" });
    expect(m.phase).toBe("inProgress");
    expect(m.serving).toBe("A");
    expect(m.tieBreak).toBeNull();
    expect(m.winner).toBeNull();
    expect(m.announce).toBeNull();
    expect(m.history).toEqual([]);
    expect(m.score).toEqual(INITIAL_SCORE);
  });

  it("carries no deuce state even for star point", () => {
    const m = createMatch(config({ target: 21 }, { scoringMode: "starPoint" }));
    expect(m.gameDeuceState).toBeUndefined();
    expect(points(m, "ABABAB").gameDeuceState).toBeUndefined();
  });

  it("ignores a best-of-1 match tie-break rule", () => {
    const m = createMatch(config({ target: 21 }, { sets: 1, superTieBreak: true }));
    expect(m.phase).toBe("inProgress");
    expect(m.tieBreak).toBeNull();
    const viaFinalSet = createMatch(
      config({ target: 21 }, { sets: 1, finalSet: "matchTieBreak7" }),
    );
    expect(viaFinalSet.phase).toBe("inProgress");
    expect(viaFinalSet.tieBreak).toBeNull();
  });

  it("honours firstServer", () => {
    const m = createMatch(config({ target: 21 }, { firstServer: "B" }));
    expect(m.serving).toBe("B");
    expect(m.pointsMatch).toEqual({ A: 0, B: 0, initialServer: "B" });
  });
});

describe("points match: raceTo", () => {
  const cfg = config({ target: 5 });

  it("counts rallies and leaves score, tieBreak and phase alone", () => {
    const s = points(createMatch(cfg), "AABAB");
    expect(counts(s)).toEqual([3, 2]);
    expect(s.phase).toBe("inProgress");
    expect(s.tieBreak).toBeNull();
    expect(s.winner).toBeNull();
    expect(s.score).toEqual(INITIAL_SCORE);
    expect(s.gameDeuceState).toBeUndefined();
  });

  it("is won by the first team to reach the target, without a margin", () => {
    let s = points(createMatch(cfg), "ABABABAB");
    expect(counts(s)).toEqual([4, 4]);
    expect(s.phase).toBe("inProgress");
    s = points(s, "B");
    expect(counts(s)).toEqual([4, 5]);
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("B");
    expect(s.score).toEqual(INITIAL_SCORE);
    expect(s.tieBreak).toBeNull();
  });

  it("is won to love", () => {
    const s = points(createMatch(cfg), "AAAAA");
    expect(counts(s)).toEqual([5, 0]);
    expect(s.winner).toBe("A");
  });

  it("does not finish when the total reaches the target", () => {
    const s = points(createMatch(cfg), "AABBA");
    expect(counts(s)).toEqual([3, 2]);
    expect(s.phase).toBe("inProgress");
  });

  it("target 1 is decided by the first rally", () => {
    const s = points(createMatch(config({ target: 1 })), "B");
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("B");
    expect(counts(s)).toEqual([0, 1]);
  });

  it("plays a full 21-point match", () => {
    const seq = "AB".repeat(20);
    let s = points(createMatch(config({ target: 21 })), seq);
    expect(counts(s)).toEqual([20, 20]);
    expect(s.phase).toBe("inProgress");
    s = points(s, "A");
    expect(s.winner).toBe("A");
    expect(s.history).toHaveLength(41);
  });

  it("throws when scoring after the finish", () => {
    const s = points(createMatch(cfg), "AAAAA");
    expect(() => scorePoint(s, "A")).toThrow("Match is already finished");
    expect(() => scorePoint(s, "B")).toThrow("Match is already finished");
  });

  it("does not mutate the previous state", () => {
    const m = createMatch(cfg);
    const s = points(m, "A");
    expect(m.pointsMatch).toEqual({ A: 0, B: 0, initialServer: "A" });
    expect(s.pointsMatch).not.toBe(m.pointsMatch);
  });
});

describe("points match: playAll", () => {
  it("plays exactly target rallies; the higher count wins", () => {
    const cfg = config({ target: 6, end: "playAll" });
    let s = points(createMatch(cfg), "AAAAA");
    expect(counts(s)).toEqual([5, 0]);
    expect(s.phase).toBe("inProgress");
    s = points(s, "B");
    expect(counts(s)).toEqual([5, 1]);
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("A");
  });

  it("the team that lost the last rally can win", () => {
    const s = points(createMatch(config({ target: 5, end: "playAll" })), "BBBAA");
    expect(counts(s)).toEqual([2, 3]);
    expect(s.winner).toBe("B");
  });

  it("an even target can end in a draw", () => {
    const s = points(createMatch(config({ target: 16, end: "playAll" })), "AB".repeat(8));
    expect(counts(s)).toEqual([8, 8]);
    expect(s.phase).toBe("finished");
    expect(s.winner).toBeNull();
    expect(s.announce).toBe("Match drawn");
    expect(() => scorePoint(s, "A")).toThrow("Match is already finished");
  });

  it("an odd target always has a winner", () => {
    const s = points(createMatch(config({ target: 7, end: "playAll" })), "ABABABA");
    expect(counts(s)).toEqual([4, 3]);
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("A");
  });

  it("target 1 is decided by the only rally", () => {
    const s = points(createMatch(config({ target: 1, end: "playAll" })), "A");
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("A");
  });

  it("plays a full 32-point match to 20-12", () => {
    const s = points(
      createMatch(config({ target: 32, end: "playAll" })),
      "A".repeat(20) + "B".repeat(12),
    );
    expect(counts(s)).toEqual([20, 12]);
    expect(s.winner).toBe("A");
    expect(s.history).toHaveLength(32);
  });
});

describe("points match: serve rotation", () => {
  it("pointsMatchServer alternates every serveChange points", () => {
    expect(pointsMatchServer("A", 0, 4)).toBe("A");
    expect(pointsMatchServer("A", 3, 4)).toBe("A");
    expect(pointsMatchServer("A", 4, 4)).toBe("B");
    expect(pointsMatchServer("A", 7, 4)).toBe("B");
    expect(pointsMatchServer("A", 8, 4)).toBe("A");
    expect(pointsMatchServer("B", 0, 1)).toBe("B");
    expect(pointsMatchServer("B", 1, 1)).toBe("A");
  });

  it("serveChange 4 (default)", () => {
    const m = createMatch(config({ target: 16, end: "playAll" }));
    expect(servers(m, "AB".repeat(8))).toBe("AAAABBBBAAAABBBB");
  });

  it("serveChange 1", () => {
    const m = createMatch(config({ target: 6, end: "playAll", serveChange: 1 }));
    expect(servers(m, "AAABBB")).toBe("ABABAB");
  });

  it("serveChange 2", () => {
    const m = createMatch(config({ target: 8, end: "playAll", serveChange: 2 }));
    expect(servers(m, "ABABABAB")).toBe("AABBAABB");
  });

  it("a serveChange that does not divide the target", () => {
    const m = createMatch(config({ target: 16, end: "playAll", serveChange: 3 }));
    expect(servers(m, "AB".repeat(8))).toBe("AAABBBAAABBBAAAB");
  });

  it("a serveChange above the target never passes the serve", () => {
    const m = createMatch(config({ target: 5, end: "playAll", serveChange: 10 }));
    expect(servers(m, "ABABA")).toBe("AAAAA");
  });

  it("does not depend on who wins the rallies", () => {
    const m = createMatch(config({ target: 12, end: "playAll" }));
    expect(servers(m, "AAAAAAAAAAAA")).toBe(servers(m, "BBBBBBBBBBBB"));
  });

  it("starts with firstServer B", () => {
    const m = createMatch(config({ target: 10, end: "playAll" }, { firstServer: "B" }));
    expect(servers(m, "AB".repeat(5))).toBe("BBBBAAAABB");
  });

  it("state.serving after the last point follows the same rule", () => {
    const end = points(createMatch(config({ target: 4 })), "AAAA");
    expect(end.phase).toBe("finished");
    expect(end.serving).toBe("B");
    const mid = points(createMatch(config({ target: 3 })), "AAA");
    expect(mid.phase).toBe("finished");
    expect(mid.serving).toBe("A");
  });
});

describe("points match: serving side", () => {
  it("serveChange 4: right, left, right, left in every turn", () => {
    const m = createMatch(config({ target: 12, end: "playAll" }));
    expect(sides(m, "AB".repeat(6))).toBe("RLRLRLRLRLRL");
  });

  it("serveChange 3: every turn restarts from the right", () => {
    const m = createMatch(config({ target: 9, end: "playAll", serveChange: 3 }));
    expect(sides(m, "ABABABABA")).toBe("RLRRLRRLR");
  });

  it("serveChange 1: always from the right", () => {
    const m = createMatch(config({ target: 4, end: "playAll", serveChange: 1 }));
    expect(sides(m, "ABAB")).toBe("RRRR");
  });

  it("serveChange 2", () => {
    const m = createMatch(config({ target: 6, end: "playAll", serveChange: 2 }));
    expect(sides(m, "ABABAB")).toBe("RLRLRL");
  });

  it("right when finished", () => {
    const s = points(createMatch(config({ target: 3 })), "AAA");
    expect(s.phase).toBe("finished");
    expect(getServingSide(s)).toBe("right");
  });
});

describe("points match: announcements", () => {
  it("announces server count first, using the server of the next point", () => {
    let s = points(createMatch(config({ target: 21 })), "A");
    expect(s.announce).toBe("1 — 0");
    s = points(s, "BB");
    expect(s.announce).toBe("1 — 2");
    // 4th point played: B serves next, so B's count comes first.
    s = points(s, "A");
    expect(s.serving).toBe("B");
    expect(s.announce).toBe("2 — 2");
    s = points(s, "B");
    expect(s.announce).toBe("3 — 2");
    s = points(s, "BBB");
    // 8th point played: back to A.
    expect(s.serving).toBe("A");
    expect(s.announce).toBe("2 — 6");
  });

  it("announces the winner with the default label", () => {
    expect(points(createMatch(config({ target: 3 })), "ABAA").announce).toBe("Match Team A");
    expect(points(createMatch(config({ target: 3 })), "BBB").announce).toBe("Match Team B");
  });

  it("uses team names", () => {
    const names = { teamNames: { A: "Ana & Bea", B: "Carla & Dani" } };
    expect(points(createMatch(config({ target: 2 }, names)), "BB").announce).toBe(
      "Match Carla & Dani",
    );
    expect(points(createMatch(config({ target: 3, end: "playAll" }, names)), "BAA").announce).toBe(
      "Match Ana & Bea",
    );
    expect(points(createMatch(config({ target: 2, end: "playAll" }, names)), "AB").announce).toBe(
      "Match drawn",
    );
  });

  it("formatAnnouncement appends the server", () => {
    const names = { teamNames: { A: "Ana & Bea", B: "Carla & Dani" } };
    const m = createMatch(config({ target: 21 }, names));
    expect(formatAnnouncement(m)).toBeNull();
    const s = points(m, "AAAB");
    expect(formatAnnouncement(s)).toBe("1 — 3");
    expect(formatAnnouncement(s, { includeServing: true })).toBe("1 — 3 (Carla & Dani serving)");
  });
});

describe("points match: undo", () => {
  it("returns the previous counts", () => {
    const s2 = points(createMatch(config({ target: 21 })), "AB");
    const s3 = points(s2, "A");
    expect(undoLastPoint(s3)).toBe(s2);
    expect(counts(undoLastPoint(s3))).toEqual([1, 1]);
  });

  it("undoes across a serve change", () => {
    const before = points(createMatch(config({ target: 21 })), "ABA");
    expect(before.serving).toBe("A");
    expect(getServingSide(before)).toBe("left");
    const after = points(before, "B");
    expect(after.serving).toBe("B");
    expect(getServingSide(after)).toBe("right");
    const undone = undoLastPoint(after);
    expect(undone.serving).toBe("A");
    expect(getServingSide(undone)).toBe("left");
    expect(undone.announce).toBe("2 — 1");
    expect(counts(undone)).toEqual([2, 1]);
    expect(points(undone, "B")).toEqual(after);
  });

  it("undoes the finishing point (raceTo) and plays on", () => {
    const before = points(createMatch(config({ target: 3 })), "AABB");
    const finished = points(before, "A");
    expect(finished.phase).toBe("finished");
    const undone = undoLastPoint(finished);
    expect(undone.phase).toBe("inProgress");
    expect(undone.winner).toBeNull();
    expect(counts(undone)).toEqual([2, 2]);
    const other = points(undone, "B");
    expect(other.winner).toBe("B");
    expect(other.announce).toBe("Match Team B");
  });

  it("undoes a draw (playAll)", () => {
    const drawn = points(createMatch(config({ target: 4, end: "playAll" })), "ABAB");
    expect(drawn.winner).toBeNull();
    expect(drawn.phase).toBe("finished");
    const undone = undoLastPoint(drawn);
    expect(undone.phase).toBe("inProgress");
    expect(counts(undone)).toEqual([2, 1]);
    expect(points(undone, "A").winner).toBe("A");
  });

  it("undoes all the way back to the start", () => {
    const m = createMatch(config({ target: 21 }));
    let s = points(m, "ABBAB");
    for (let i = 0; i < 5; i++) s = undoLastPoint(s);
    expect(s).toBe(m);
    expect(() => undoLastPoint(s)).toThrow("No history to undo");
  });
});

describe("points match: persistence", () => {
  it("round-trips a mid-match state through JSON and continues identically", () => {
    const cfg = config({ target: 11, serveChange: 3 }, { firstServer: "B" });
    // History nests every earlier snapshot, so its JSON doubles per point:
    // persist without it, as a consumer would.
    const live: MatchState = { ...points(createMatch(cfg), "ABBAB"), history: [] };
    const revived: MatchState = JSON.parse(JSON.stringify(live));
    expect(revived).toEqual(live);
    expect(revived.pointsMatch).toEqual({ A: 2, B: 3, initialServer: "B" });
    expect(getServingSide(revived)).toBe(getServingSide(live));

    const rest = "AABABBBBBBB";
    const a = points(live, rest);
    const b = points(revived, rest);
    expect(b).toEqual(a);
    expect(b.phase).toBe("finished");
    expect(b.winner).toBe("B");
    expect(counts(undoLastPoint(b))).toEqual(counts(undoLastPoint(a)));
  });

  it("serialises the documented shape", () => {
    const s = points(createMatch(config({ target: 16 })), "A");
    const { history: _history, ...rest } = s;
    expect(JSON.parse(JSON.stringify(rest))).toEqual({
      config: { ...BASE, pointsMatch: { target: 16 } },
      score: INITIAL_SCORE,
      phase: "inProgress",
      serving: "A",
      tieBreak: null,
      winner: null,
      announce: "1 — 0",
      pointsMatch: { A: 1, B: 0, initialServer: "A" },
    });
  });

  it("rejects a points-match config on a state without counts", () => {
    const setBased = createMatch(BASE);
    const broken: MatchState = { ...setBased, config: config({ target: 16 }) };
    expect(() => scorePoint(broken, "A")).toThrow(/pointsMatch/);
  });
});

describe("points match: live-config helpers are no-ops", () => {
  const cfg = config({ target: 21 }, { sets: 1 });

  it.each([
    ["at the start", ""],
    ["mid-match", "ABBA"],
  ])("%s", (_name, seq) => {
    const s = points(createMatch(cfg), seq);
    expect(setScoringMode(s, "starPoint")).toBe(s);
    expect(setScoringMode(s, "advantage")).toBe(s);
    expect(setFinalSet(s, "matchTieBreak10")).toBe(s);
    expect(setFinalSet(s, "advantage")).toBe(s);
    expect(setSuperTieBreak(s, true)).toBe(s);
    expect(setSuperTieBreak(s, false)).toBe(s);
  });

  it("with a finalSet config too", () => {
    const s = createMatch(config({ target: 21 }, { sets: 1, finalSet: "sameAsOthers" }));
    expect(setSuperTieBreak(s, true)).toBe(s);
    expect(setFinalSet(s, "matchTieBreak7")).toBe(s);
  });

  it("on a finished points match", () => {
    const s = points(createMatch(config({ target: 2 })), "AA");
    expect(setScoringMode(s, "advantage")).toBe(s);
    expect(setFinalSet(s, "advantage")).toBe(s);
    expect(setSuperTieBreak(s, true)).toBe(s);
  });
});

describe("points match: mismatched and malformed states", () => {
  it("decides raceTo from the counts, not from who scored last", () => {
    const live = points(createMatch(config({ target: 21 })), "AAAAAAB");
    const lowered: MatchState = { ...live, config: config({ target: 5 }) };
    const s = scorePoint(lowered, "B");
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("A");
    expect(counts(s)).toEqual([6, 2]);
  });

  it("rejects counts that are not non-negative integers", () => {
    const live = createMatch(config({ target: 5 }));
    const bad = (pm: unknown): MatchState =>
      JSON.parse(JSON.stringify({ ...live, pointsMatch: pm }));
    expect(() => scorePoint(bad({ A: "1", B: 1, initialServer: "A" }), "A")).toThrow(/counts/);
    expect(() => scorePoint(bad({ A: 1, B: -1, initialServer: "A" }), "A")).toThrow(/counts/);
    expect(() => scorePoint(bad({ A: 1.5, B: 0, initialServer: "A" }), "A")).toThrow(/counts/);
  });

  it("rejects points counts on a state whose config is set-based", () => {
    const live = points(createMatch(config({ target: 16 })), "AB");
    const stale: MatchState = { ...live, config: BASE };
    expect(() => scorePoint(stale, "A")).toThrow(/not a points match/);
  });

  it("treats a null pointsMatch in the state as absent for a set-based match", () => {
    const revived: MatchState = JSON.parse(
      JSON.stringify({ ...createMatch(BASE), pointsMatch: null }),
    );
    expect(scorePoint(revived, "A").score.A.points).toBe("15");
    expect(getServingSide(revived)).toBe("right");
  });

  it("getServingSide never throws on an invalid points-match config", () => {
    const live = points(createMatch(config({ target: 16, serveChange: 3 })), "AAA");
    const stored = { ...live, history: [] };
    const badEnd: MatchState = JSON.parse(
      JSON.stringify({
        ...stored,
        config: { ...BASE, pointsMatch: { target: 16, serveChange: 3, end: "winBy2" } },
      }),
    );
    expect(getServingSide(badEnd)).toBe("right");

    const badSets: MatchState = JSON.parse(
      JSON.stringify({ ...stored, config: { ...stored.config, gamesPerSet: 5 } }),
    );
    expect(getServingSide(badSets)).toBe("right");

    const badTurn: MatchState = {
      ...live,
      config: { ...BASE, pointsMatch: { target: 16, serveChange: 0 } },
    };
    // Falls back to the default interval of 4: the fourth point is from the left.
    expect(getServingSide(badTurn)).toBe("left");
  });

  it("getServingSide uses set rules when the state has no counts", () => {
    const setBased = createMatch(BASE);
    const mismatched: MatchState = { ...scorePoint(setBased, "A"), config: config({ target: 16 }) };
    expect(getServingSide(mismatched)).toBe("left");
  });

  it("createMatch rejects an invalid serveChange", () => {
    expect(() => createMatch(config({ target: 16, serveChange: 0 }))).toThrow(RangeError);
    expect(() => createMatch(config({ target: 16, serveChange: 1000 }))).toThrow(RangeError);
  });

  it("names the would-be next server in the serving suffix after the end", () => {
    const won = points(createMatch(config({ target: 4 })), "AAAA");
    expect(formatAnnouncement(won, { includeServing: true })).toBe("Match Team A (Team B serving)");
    const drawn = points(createMatch(config({ target: 4, end: "playAll" })), "ABAB");
    expect(formatAnnouncement(drawn, { includeServing: true })).toBe(
      "Match drawn (Team B serving)",
    );
  });
});

describe("points match: a 1.3.0 state plays on unchanged", () => {
  it("revives a literal 1.3.0 mid-match JSON and scores by set rules", () => {
    const stored = `{"config":{"sets":3,"scoringMode":"goldenPoint","superTieBreak":false},"score":{"A":{"points":"30","games":2,"sets":0,"setGames":[2]},"B":{"points":"40","games":1,"sets":0,"setGames":[1]}},"phase":"inProgress","serving":"B","tieBreak":null,"winner":null,"announce":"Forty — Thirty","history":[]}`;
    const revived: MatchState = JSON.parse(stored);
    const s = scorePoint(revived, "B");
    expect(s.score.B.games).toBe(2);
    expect(s.score.A.points).toBe("0");
    expect(s.serving).toBe("A");
    expect("pointsMatch" in s).toBe(false);
    expect(undoLastPoint(s)).toBe(revived);
  });
});
