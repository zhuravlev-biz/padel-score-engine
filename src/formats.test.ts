import { createMatch } from "./match.js";
import { normalizeConfig } from "./rules.js";
import { scorePoint, setFinalSet, setSuperTieBreak } from "./scoring.js";
import { getServingSide } from "./serve-side.js";
import { tieBreakServer } from "./serve.js";
import { scoreTieBreakPoint } from "./tiebreak.js";
import type { MatchConfig, MatchState, Team } from "./types.js";
import { undoLastPoint } from "./undo.js";

function points(state: MatchState, seq: string): MatchState {
  let s = state;
  for (const ch of seq) {
    const team: Team = ch === "A" ? "A" : "B";
    s = scorePoint(s, team);
  }
  return s;
}

/** Each letter wins one game to love. */
function games(state: MatchState, seq: string): MatchState {
  return points(state, [...seq].map((t) => t.repeat(4)).join(""));
}

const ALL6 = "ABABABABABAB"; // alternating games to 6-6
const SETS_1_1 = "AAAAAABBBBBB";

function gamesOf(s: MatchState): [number, number] {
  return [s.score.A.games, s.score.B.games];
}

function withoutConfig(s: MatchState): unknown {
  const { config: _config, history, ...rest } = s;
  return { ...rest, history: history.length };
}

describe("normalizeConfig", () => {
  it("resolves v1 defaults", () => {
    expect(normalizeConfig({ sets: 3, scoringMode: "goldenPoint", superTieBreak: false })).toEqual({
      sets: 3,
      setsToWin: 2,
      scoringMode: "goldenPoint",
      gamesPerSet: 6,
      tieBreakAt: 6,
      tieBreakTo: 7,
      finalSet: "sameAsOthers",
      firstServer: "A",
      pointsMatch: null,
    });
  });

  it("maps legacy superTieBreak to matchTieBreak10", () => {
    const n = normalizeConfig({ sets: 5, scoringMode: "advantage", superTieBreak: true });
    expect(n.finalSet).toBe("matchTieBreak10");
    expect(n.setsToWin).toBe(3);
  });

  it("finalSet wins over superTieBreak", () => {
    const n = normalizeConfig({
      sets: 3,
      scoringMode: "advantage",
      superTieBreak: true,
      finalSet: "advantage",
    });
    expect(n.finalSet).toBe("advantage");
  });

  it("tieBreakAt defaults to gamesPerSet; null is kept", () => {
    expect(
      normalizeConfig({ sets: 1, scoringMode: "advantage", superTieBreak: false, gamesPerSet: 8 })
        .tieBreakAt,
    ).toBe(8);
    expect(
      normalizeConfig({ sets: 1, scoringMode: "advantage", superTieBreak: false, tieBreakAt: null })
        .tieBreakAt,
    ).toBeNull();
  });

  it("rejects a non-integer or non-positive tieBreakAt", () => {
    expect(() =>
      normalizeConfig({ sets: 1, scoringMode: "advantage", superTieBreak: false, tieBreakAt: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      normalizeConfig({ sets: 1, scoringMode: "advantage", superTieBreak: false, tieBreakAt: 2.5 }),
    ).toThrow(RangeError);
  });

  it("rejects a tieBreakAt that would end a set below gamesPerSet", () => {
    const base: MatchConfig = { sets: 3, scoringMode: "advantage", superTieBreak: false };
    expect(() => normalizeConfig({ ...base, tieBreakAt: 4 })).toThrow(RangeError);
    expect(normalizeConfig({ ...base, tieBreakAt: 5 }).tieBreakAt).toBe(5);
    expect(normalizeConfig({ ...base, gamesPerSet: 4, tieBreakAt: 3 }).tieBreakAt).toBe(3);
    expect(() => normalizeConfig({ ...base, gamesPerSet: 4, tieBreakAt: 2 })).toThrow(RangeError);
    expect(normalizeConfig({ ...base, tieBreakAt: 12 }).tieBreakAt).toBe(12);
  });

  it.each([
    '{"sets":2,"scoringMode":"advantage","superTieBreak":false}',
    '{"sets":3,"scoringMode":"advantage","superTieBreak":false,"gamesPerSet":5}',
    '{"sets":3,"scoringMode":"advantage","superTieBreak":false,"tieBreakTo":9}',
    '{"sets":3,"scoringMode":"advantage","superTieBreak":false,"finalSet":"noTieBreak"}',
  ])("rejects an untyped config outside the domain: %s", (json) => {
    const config: MatchConfig = JSON.parse(json);
    expect(() => normalizeConfig(config)).toThrow(RangeError);
    expect(() => createMatch(config)).toThrow(RangeError);
  });

  it("never rewrites the stored config", () => {
    const config: MatchConfig = Object.freeze({
      sets: 3,
      scoringMode: "advantage",
      superTieBreak: false,
    });
    const s = games(createMatch(config), "AAAAAA");
    expect(s.config).toBe(config);
    expect(JSON.stringify(s.config)).toBe(
      '{"sets":3,"scoringMode":"advantage","superTieBreak":false}',
    );
  });
});

describe("best of 1", () => {
  const config: MatchConfig = { sets: 1, scoringMode: "advantage", superTieBreak: false };

  it("winning the only set wins the match", () => {
    const s = games(createMatch(config), "AAAABBAA");
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("A");
    expect(s.score.A.sets).toBe(1);
  });

  it("plays a 7-point tie-break at 6-6 that decides the match", () => {
    let s = games(createMatch(config), ALL6);
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak?.target).toBe(7);
    s = points(s, "BBBBBBB");
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("B");
    expect(s.score.B.setGames[0]).toBe(7);
    expect(s.score.A.setGames[0]).toBe(6);
  });

  it("with a match tie-break rule, the match is a lone match tie-break from the start", () => {
    const m = createMatch({ ...config, finalSet: "matchTieBreak10", firstServer: "B" });
    expect(m.phase).toBe("superTieBreak");
    expect(m.tieBreak).toEqual({ A: 0, B: 0, target: 10, initialServer: "B" });
    expect(m.serving).toBe("B");
    let s = points(m, "ABABABABABABABABAB"); // 9-9
    expect(s.phase).toBe("superTieBreak");
    s = points(s, "AA");
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("A");
    expect(s.score.A.setGames[0]).toBe(1);
    expect(s.score.B.setGames[0]).toBe(0);
  });
});

describe("finalSet: advantage", () => {
  const config: MatchConfig = {
    sets: 3,
    scoringMode: "advantage",
    superTieBreak: false,
    finalSet: "advantage",
  };

  it("earlier sets still use a tie-break at 6-6", () => {
    const s = games(createMatch(config), ALL6);
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak?.target).toBe(7);
  });

  it("final set plays on past 6-6 and is won 9-7", () => {
    let s = games(createMatch(config), SETS_1_1 + ALL6);
    expect(s.phase).toBe("inProgress");
    expect(s.tieBreak).toBeNull();
    s = games(s, "ABA");
    expect(gamesOf(s)).toEqual([8, 7]);
    expect(s.phase).toBe("inProgress");
    s = games(s, "BAA");
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("A");
    expect(s.score.A.setGames).toEqual([6, 0, 10, 0]);
    expect(s.score.B.setGames).toEqual([0, 6, 8, 0]);
  });

  it("final set 9-7 exactly", () => {
    const s = games(createMatch(config), `${SETS_1_1 + ALL6}ABAA`);
    expect(s.winner).toBe("A");
    expect(s.score.A.setGames[2]).toBe(9);
    expect(s.score.B.setGames[2]).toBe(7);
  });
});

describe("finalSet: tieBreak10", () => {
  const config: MatchConfig = {
    sets: 3,
    scoringMode: "advantage",
    superTieBreak: false,
    finalSet: "tieBreak10",
  };

  it("non-final sets keep the 7-point tie-break", () => {
    let s = games(createMatch(config), ALL6);
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak?.target).toBe(7);
    s = points(s, "AAAAAAA");
    expect(s.score.A.sets).toBe(1);
  });

  it("final set tie-break at 6-6 is to 10 with a 2-point margin", () => {
    let s = games(createMatch(config), SETS_1_1 + ALL6);
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak?.target).toBe(10);
    s = points(s, "ABABABABABABABABABA"); // 10-9
    expect(s.phase).toBe("tieBreak");
    s = points(s, "BBB"); // 10-12
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("B");
    expect(s.score.B.setGames[2]).toBe(7);
  });

  it("with advantage sets, the final-set tie-break falls at gamesPerSet-all", () => {
    const s = games(
      createMatch({ ...config, tieBreakAt: null }),
      `${"ABABABABABABAA"}${"BBBBBB"}${ALL6}`,
    );
    expect(s.score.A.setGames[0]).toBe(8);
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak?.target).toBe(10);
  });
});

describe("finalSet: matchTieBreak7", () => {
  const config: MatchConfig = {
    sets: 3,
    scoringMode: "advantage",
    superTieBreak: false,
    finalSet: "matchTieBreak7",
  };

  it("replaces the deciding set with a 7-point match tie-break", () => {
    let s = games(createMatch(config), SETS_1_1);
    expect(s.phase).toBe("superTieBreak");
    expect(s.tieBreak?.target).toBe(7);
    expect(s.tieBreak?.initialServer).toBe(s.serving);
    s = points(s, "ABABABABABAB"); // 6-6
    s = points(s, "A"); // 7-6 - margin 2 still needed
    expect(s.phase).toBe("superTieBreak");
    s = points(s, "A");
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("A");
    expect(s.score.A.setGames[2]).toBe(1);
  });
});

describe("Fast4: 4-game sets, tie-break at 3-3 to 5, golden point", () => {
  const config: MatchConfig = {
    sets: 3,
    scoringMode: "goldenPoint",
    superTieBreak: false,
    gamesPerSet: 4,
    tieBreakAt: 3,
    tieBreakTo: 5,
  };

  it("set is won 4-2", () => {
    const s = games(createMatch(config), "AABBAA");
    expect(s.score.A.sets).toBe(1);
    expect(s.score.A.setGames[0]).toBe(4);
    expect(s.score.B.setGames[0]).toBe(2);
  });

  it("golden point decides a game at deuce", () => {
    const s = points(createMatch(config), "AAABBBB");
    expect(gamesOf(s)).toEqual([0, 1]);
  });

  it("tie-break at 3-3 to 5 with a deciding point at 4-4", () => {
    let s = games(createMatch(config), "ABABAB");
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak?.target).toBe(5);
    s = points(s, "ABABABAB"); // 4-4
    expect(s.phase).toBe("tieBreak");
    s = points(s, "B"); // 4-5: no margin needed
    expect(s.phase).toBe("inProgress");
    expect(s.score.B.sets).toBe(1);
    expect(s.score.B.setGames[0]).toBe(4);
    expect(s.score.A.setGames[0]).toBe(3);
  });

  it("tie-break serve follows 1-2-2 and the first receiver serves the next set", () => {
    let s = games(createMatch(config), "ABABAB");
    const initial = s.serving;
    expect(s.tieBreak?.initialServer).toBe(initial);
    const seq = "ABABABABB";
    for (let i = 0; i < seq.length - 1; i++) {
      s = points(s, seq.charAt(i));
      expect(s.serving).toBe(tieBreakServer(initial, i + 1));
      expect(getServingSide(s)).toBe((i + 1) % 2 === 0 ? "right" : "left");
    }
    s = points(s, "B");
    expect(s.phase).toBe("inProgress");
    expect(s.serving).not.toBe(initial);
  });
});

describe("short sets: 4 games, tie-break at 4-4", () => {
  const config: MatchConfig = {
    sets: 3,
    scoringMode: "advantage",
    superTieBreak: false,
    gamesPerSet: 4,
  };

  it("4-3 does not win; 5-3 does", () => {
    let s = games(createMatch(config), "ABABABA");
    expect(gamesOf(s)).toEqual([4, 3]);
    expect(s.score.A.sets).toBe(0);
    s = games(s, "A");
    expect(s.score.A.sets).toBe(1);
    expect(s.score.A.setGames[0]).toBe(5);
  });

  it("tie-break at 4-4 (default 7 points)", () => {
    let s = games(createMatch(config), "ABABABAB");
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak?.target).toBe(7);
    s = points(s, "AAAAAAA");
    expect(s.score.A.setGames[0]).toBe(5);
  });

  it("short-set 5-point tie-break at 4-4", () => {
    let s = games(createMatch({ ...config, tieBreakTo: 5 }), "ABABABAB");
    expect(s.tieBreak?.target).toBe(5);
    s = points(s, "AAAAA");
    expect(s.score.A.sets).toBe(1);
  });
});

describe("pro set: one set to 8 games", () => {
  const config: MatchConfig = {
    sets: 1,
    scoringMode: "advantage",
    superTieBreak: false,
    gamesPerSet: 8,
  };

  it("no tie-break at 6-6 or 7-7; 8-6 wins", () => {
    let s = games(createMatch(config), `${ALL6}AB`);
    expect(gamesOf(s)).toEqual([7, 7]);
    expect(s.phase).toBe("inProgress");
    s = games(createMatch(config), `${ALL6}AA`);
    expect(s.phase).toBe("finished");
    expect(s.score.A.setGames[0]).toBe(8);
  });

  it("tie-break at 8-8 decides it 9-8", () => {
    let s = games(createMatch(config), `${ALL6}ABAB`);
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak?.target).toBe(7);
    s = points(s, "BBBBBBB");
    expect(s.winner).toBe("B");
    expect(s.score.B.setGames[0]).toBe(9);
    expect(s.score.A.setGames[0]).toBe(8);
  });
});

describe("tieBreakAt: null (advantage sets throughout)", () => {
  const config: MatchConfig = {
    sets: 3,
    scoringMode: "advantage",
    superTieBreak: false,
    tieBreakAt: null,
  };

  it("every set plays on until a 2-game margin", () => {
    let s = games(createMatch(config), ALL6);
    expect(s.phase).toBe("inProgress");
    s = games(s, "ABBB");
    expect(s.score.B.sets).toBe(1);
    expect(s.score.B.setGames[0]).toBe(9);
    s = games(s, `AAAAAA${ALL6}ABAB`);
    expect(gamesOf(s)).toEqual([8, 8]);
    expect(s.phase).toBe("inProgress");
    s = games(s, "AA");
    expect(s.winner).toBe("A");
  });
});

describe("best of 5 with matchTieBreak10", () => {
  const config: MatchConfig = {
    sets: 5,
    scoringMode: "advantage",
    superTieBreak: false,
    finalSet: "matchTieBreak10",
  };

  it("sets 1-4 use a 7-point tie-break; 2-2 goes to a 10-point match tie-break", () => {
    let s = games(createMatch(config), "AAAAAABBBBBB");
    s = games(s, ALL6);
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak?.target).toBe(7);
    s = points(s, "AAAAAAA");
    expect(s.score.A.sets).toBe(2);
    s = games(s, "BBBBBB");
    expect(s.phase).toBe("superTieBreak");
    expect(s.tieBreak?.target).toBe(10);
    s = points(s, "BBBBBBBBBB");
    expect(s.winner).toBe("B");
    expect(s.score.B.sets).toBe(3);
  });

  it("is identical to legacy superTieBreak: true", () => {
    const legacy = games(
      createMatch({ sets: 5, scoringMode: "advantage", superTieBreak: true }),
      `AAAAAABBBBBB${ALL6}`,
    );
    const modern = games(createMatch(config), `AAAAAABBBBBB${ALL6}`);
    expect(withoutConfig(modern)).toEqual(withoutConfig(legacy));
  });
});

describe("undo across the new transitions", () => {
  it("undoes the point that started a Fast4 tie-break and the deciding point", () => {
    const config: MatchConfig = {
      sets: 3,
      scoringMode: "goldenPoint",
      superTieBreak: false,
      gamesPerSet: 4,
      tieBreakAt: 3,
      tieBreakTo: 5,
    };
    const beforeTb = points(games(createMatch(config), "ABABA"), "BBB");
    const atTb = points(beforeTb, "B");
    expect(atTb.phase).toBe("tieBreak");
    expect(undoLastPoint(atTb)).toBe(beforeTb);

    const at44 = points(atTb, "ABABABAB");
    const setWon = points(at44, "A");
    expect(setWon.score.A.sets).toBe(1);
    expect(undoLastPoint(setWon)).toBe(at44);
    expect(undoLastPoint(setWon).tieBreak).toEqual({ ...at44.tieBreak });
  });

  it("undoes into and out of a 7-point match tie-break", () => {
    const config: MatchConfig = {
      sets: 3,
      scoringMode: "advantage",
      superTieBreak: false,
      finalSet: "matchTieBreak7",
    };
    const before = points(games(createMatch(config), "AAAAAABBBBB"), "BBB");
    const mtb = points(before, "B");
    expect(mtb.phase).toBe("superTieBreak");
    const back = undoLastPoint(mtb);
    expect(back.phase).toBe("inProgress");
    expect(back.score.B.games).toBe(5);

    const done = points(mtb, "AAAAAAA");
    expect(done.phase).toBe("finished");
    const reopened = undoLastPoint(done);
    expect(reopened.phase).toBe("superTieBreak");
    expect(reopened.tieBreak?.A).toBe(6);
  });

  it("undoes the match-winning game of an advantage final set", () => {
    const config: MatchConfig = {
      sets: 3,
      scoringMode: "advantage",
      superTieBreak: false,
      finalSet: "advantage",
    };
    const s = games(createMatch(config), `${SETS_1_1 + ALL6}ABA`);
    const almost = points(s, "AAA");
    const done = points(almost, "A");
    expect(done.winner).toBe("A");
    const back = undoLastPoint(done);
    expect(back.phase).toBe("inProgress");
    expect(gamesOf(back)).toEqual([8, 7]);
    expect(back.score.A.points).toBe("40");
  });
});

describe("legacy superTieBreak equivalence", () => {
  function randomRun(config: MatchConfig, seed: number): MatchState[] {
    let x = seed;
    const rnd = () => {
      x = (x * 1103515245 + 12345) & 0x7fffffff;
      return x / 0x7fffffff;
    };
    const out: MatchState[] = [];
    let s = createMatch(config);
    while (s.phase !== "finished") {
      s = scorePoint(s, rnd() < 0.5 ? "A" : "B");
      out.push(s);
    }
    return out;
  }

  it.each([3, 5] as const)(
    "superTieBreak: true ≡ finalSet: matchTieBreak10 (best of %i)",
    (sets) => {
      for (let seed = 1; seed <= 20; seed++) {
        const legacy = randomRun({ sets, scoringMode: "advantage", superTieBreak: true }, seed);
        const modern = randomRun(
          { sets, scoringMode: "advantage", superTieBreak: false, finalSet: "matchTieBreak10" },
          seed,
        );
        expect(modern.map(withoutConfig)).toEqual(legacy.map(withoutConfig));
      }
    },
  );

  it("finalSet: sameAsOthers ≡ superTieBreak: false", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const a = randomRun({ sets: 3, scoringMode: "starPoint", superTieBreak: false }, seed);
      const b = randomRun(
        { sets: 3, scoringMode: "starPoint", superTieBreak: false, finalSet: "sameAsOthers" },
        seed,
      );
      expect(b.map(withoutConfig)).toEqual(a.map(withoutConfig));
    }
  });

  it("finalSet wins when both are given", () => {
    const s = games(
      createMatch({
        sets: 3,
        scoringMode: "advantage",
        superTieBreak: true,
        finalSet: "advantage",
      }),
      SETS_1_1 + ALL6,
    );
    expect(s.phase).toBe("inProgress");
    expect(s.tieBreak).toBeNull();
  });
});

describe("v1 persisted state", () => {
  // A MatchState as stored by engine <=1.2 (config has no new fields).
  const V1_JSON =
    '{"config":{"sets":3,"scoringMode":"advantage","superTieBreak":false,"teamNames":{"A":"Ana","B":"Bea"}},' +
    '"score":{"A":{"points":"30","games":5,"sets":1,"setGames":[6,3,5]},' +
    '"B":{"points":"40","games":5,"sets":1,"setGames":[4,6,5]}},' +
    '"phase":"inProgress","serving":"A","tieBreak":null,"winner":null,' +
    '"announce":"Thirty — Forty","history":[]}';
  const CONFIG_JSON = JSON.stringify(JSON.parse(V1_JSON).config);

  it("continues identically: 7-point tie-break at 6-6 in the final set", () => {
    const state: MatchState = JSON.parse(V1_JSON);
    let s = points(state, "B");
    expect(gamesOf(s)).toEqual([5, 6]);
    expect(s.announce).toBe("Game Bea");
    expect(s.serving).toBe("B");
    s = games(s, "A");
    expect(s.phase).toBe("tieBreak");
    expect(s.tieBreak).toEqual({ A: 0, B: 0, target: 7, initialServer: "A" });
    s = points(s, "AAAAAAA");
    expect(s.phase).toBe("finished");
    expect(s.announce).toBe("Game, set and match Ana");
    expect(s.score.A.setGames).toEqual([6, 3, 7, 0]);
    expect(JSON.stringify(s.config)).toBe(CONFIG_JSON);
    expect(s.history.every((h) => JSON.stringify(h.config) === CONFIG_JSON)).toBe(true);
  });

  it("round-trips through JSON mid-match without drift", () => {
    const state: MatchState = JSON.parse(V1_JSON);
    const live = points(state, "AABA");
    const revived: MatchState = JSON.parse(JSON.stringify(live));
    expect(withoutConfig(points(revived, "BBBB"))).toEqual(withoutConfig(points(live, "BBBB")));
  });
});

describe("5- and 10-point tie-break mechanics", () => {
  it("target 5 needs no margin at 4-4; target 7 still does at 6-6", () => {
    expect(scoreTieBreakPoint({ A: 4, B: 4, target: 5, initialServer: "A" }, "A").won).toBe(true);
    expect(scoreTieBreakPoint({ A: 3, B: 4, target: 5, initialServer: "A" }, "A").won).toBe(false);
    expect(scoreTieBreakPoint({ A: 6, B: 6, target: 7, initialServer: "A" }, "A").won).toBe(false);
    expect(scoreTieBreakPoint({ A: 9, B: 9, target: 10, initialServer: "A" }, "A").won).toBe(false);
  });

  it("serving side parity holds through a 10-point tie-break", () => {
    let s = games(
      createMatch({
        sets: 3,
        scoringMode: "advantage",
        superTieBreak: false,
        finalSet: "tieBreak10",
      }),
      SETS_1_1 + ALL6,
    );
    for (let i = 1; i <= 18; i++) {
      s = points(s, i % 2 === 0 ? "A" : "B");
      expect(getServingSide(s)).toBe(i % 2 === 0 ? "right" : "left");
      expect(s.serving).toBe(tieBreakServer(s.tieBreak?.initialServer ?? "A", i));
    }
  });
});

describe("setFinalSet", () => {
  const base: MatchConfig = { sets: 3, scoringMode: "advantage", superTieBreak: false };

  it("turns a pristine final set into a match tie-break of the chosen length", () => {
    const s = games(createMatch(base), SETS_1_1);
    const next = setFinalSet(s, "matchTieBreak7");
    expect(next.phase).toBe("superTieBreak");
    expect(next.tieBreak?.target).toBe(7);
    expect(next.config.finalSet).toBe("matchTieBreak7");
    expect(next.history).toBe(s.history);
  });

  it("re-targets a pristine match tie-break and reopens it as a full set", () => {
    const s = games(createMatch({ ...base, finalSet: "matchTieBreak10" }), SETS_1_1);
    const seven = setFinalSet(s, "matchTieBreak7");
    expect(seven.tieBreak?.target).toBe(7);
    const full = setFinalSet(seven, "advantage");
    expect(full.phase).toBe("inProgress");
    expect(full.tieBreak).toBeNull();
  });

  it("converts a pristine final-set tie-break at 6-6", () => {
    const s = games(createMatch(base), SETS_1_1 + ALL6);
    expect(s.tieBreak?.target).toBe(7);
    expect(setFinalSet(s, "tieBreak10").tieBreak?.target).toBe(10);
    const mtb = setFinalSet(s, "matchTieBreak10");
    expect(mtb.phase).toBe("superTieBreak");
    const adv = setFinalSet(s, "advantage");
    expect(adv.phase).toBe("inProgress");
    expect(games(adv, "AA").winner).toBe("A");
  });

  it("only changes the config once the decider is under way", () => {
    const s = points(games(createMatch(base), SETS_1_1), "A");
    const next = setFinalSet(s, "matchTieBreak7");
    expect(next.phase).toBe("inProgress");
    expect(next.score).toBe(s.score);
    const tb = games(points(next, "AAA"), "BABABABABAB");
    expect(tb.phase).toBe("superTieBreak");
    expect(tb.tieBreak?.target).toBe(7);
  });

  it("reopens a best-of-1 lone match tie-break as a full set before its first point", () => {
    const lone = createMatch({ ...base, sets: 1, finalSet: "matchTieBreak10" });
    expect(lone.phase).toBe("superTieBreak");
    const full = setFinalSet(lone, "sameAsOthers");
    expect(full.phase).toBe("inProgress");
    expect(full.tieBreak).toBeNull();
    expect(games(full, "AAAAAA").winner).toBe("A");
    const started = points(lone, "A");
    expect(setFinalSet(started, "sameAsOthers").phase).toBe("superTieBreak");
  });

  it("is a no-op when the effective rule already matches or the match is over", () => {
    const legacy = createMatch({ ...base, superTieBreak: true });
    expect(setFinalSet(legacy, "matchTieBreak10")).toBe(legacy);
    const done = games(createMatch(base), "AAAAAAAAAAAA");
    expect(setFinalSet(done, "advantage")).toBe(done);
  });

  it("keeps a legacy superTieBreak flag in sync", () => {
    const legacy = createMatch({ ...base, superTieBreak: true });
    expect(setFinalSet(legacy, "matchTieBreak7").config).toEqual({
      ...base,
      superTieBreak: false,
      finalSet: "matchTieBreak7",
    });
    const plain = createMatch(base);
    expect(setFinalSet(plain, "matchTieBreak10").config).toEqual({
      ...base,
      superTieBreak: true,
      finalSet: "matchTieBreak10",
    });
  });

  it("setSuperTieBreak delegates when the config uses finalSet", () => {
    const s = games(createMatch({ ...base, finalSet: "tieBreak10" }), SETS_1_1);
    const on = setSuperTieBreak(s, true);
    expect(on.phase).toBe("superTieBreak");
    expect(on.config.finalSet).toBe("matchTieBreak10");
    expect(setSuperTieBreak(s, false)).toBe(s);
    const off = setSuperTieBreak(
      games(createMatch({ ...base, finalSet: "matchTieBreak7" }), SETS_1_1),
      false,
    );
    expect(off.phase).toBe("inProgress");
    expect(off.config.finalSet).toBe("sameAsOthers");
  });
});
