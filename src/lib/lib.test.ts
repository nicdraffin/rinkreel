import { describe, expect, it } from "vitest";
import { parseCsv, parseRoster, toCsv } from "./csv";
import { draftFromResults } from "./feedback-draft";
import { rankEvaluation } from "./scoring";

describe("rankEvaluation", () => {
  const drills = [
    { id: "lap", lower_is_better: true },
    { id: "shot", lower_is_better: false },
  ];

  it("ranks the best drill results and evaluator scores first", () => {
    const rows = rankEvaluation(
      [
        { playerId: "slow", results: { lap: 19, shot: 4 }, evaluatorScores: [3] },
        { playerId: "fast", results: { lap: 16, shot: 8 }, evaluatorScores: [5] },
        { playerId: "mid", results: { lap: 17.5, shot: 6 }, evaluatorScores: [4] },
      ],
      drills,
      0.5,
    );
    expect(rows.map((r) => r.playerId)).toEqual(["fast", "mid", "slow"]);
    expect(rows[0].combined).toBe(100); // best at everything, top evaluator score
    expect(rows[0].rank).toBe(1);
    expect(rows[2].combined).toBe(25); // worst drills (0) + evaluator 3/5 -> 0.5 * 0.5
  });

  it("treats a faster time as better and more hits as better", () => {
    const [first] = rankEvaluation(
      [
        { playerId: "a", results: { lap: 16 }, evaluatorScores: [3] },
        { playerId: "b", results: { lap: 18 }, evaluatorScores: [3] },
      ],
      drills,
      1,
    );
    expect(first.playerId).toBe("a");
    expect(first.drillScore).toBe(1);
  });

  it("honours the weighting", () => {
    const inputs = [
      { playerId: "drills", results: { lap: 16 }, evaluatorScores: [1] },
      { playerId: "eye-test", results: { lap: 19 }, evaluatorScores: [5] },
    ];
    expect(rankEvaluation(inputs, drills, 0.8)[0].playerId).toBe("drills");
    expect(rankEvaluation(inputs, drills, 0.2)[0].playerId).toBe("eye-test");
  });

  it("leaves players unranked until they have a drill result and an evaluator score", () => {
    const rows = rankEvaluation(
      [
        { playerId: "complete", results: { lap: 17 }, evaluatorScores: [4] },
        { playerId: "no-eval", results: { lap: 16 }, evaluatorScores: [] },
        { playerId: "no-drills", results: {}, evaluatorScores: [5] },
      ],
      drills,
      0.5,
    );
    expect(rows[0].playerId).toBe("complete");
    expect(rows.filter((r) => r.rank == null).map((r) => r.playerId).sort()).toEqual(["no-drills", "no-eval"]);
  });

  it("gives tied players the same rank", () => {
    const rows = rankEvaluation(
      [
        { playerId: "a", results: { lap: 17 }, evaluatorScores: [4] },
        { playerId: "b", results: { lap: 17 }, evaluatorScores: [4] },
        { playerId: "c", results: { lap: 19 }, evaluatorScores: [2] },
      ],
      drills,
      0.5,
    );
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3]);
  });

  it("averages several evaluators", () => {
    const [row] = rankEvaluation([{ playerId: "a", results: { lap: 17 }, evaluatorScores: [3, 4, 5] }], drills, 0.5);
    expect(row.evaluatorAvg).toBe(4);
  });
});

describe("csv", () => {
  it("parses quoted fields, escaped quotes and CRLF", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n\r\n')).toEqual([["a", "b"], ["x, y", 'say "hi"']]);
  });

  it("round-trips through toCsv", () => {
    const rows = [["name", "note"], ["O'Brien, Pat", 'said "go"'], ["plain", ""]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });

  it("imports a roster and normalises values", () => {
    const { rows, errors } = parseRoster(
      "First Name,last_name,birth_year,position,shoots,jersey,guardian_email\nLiam,Carter,2013,c,left,14,Sarah@Example.com\nAva,Nguyen,2012,,,,\n",
    );
    expect(errors).toEqual([]);
    expect(rows[0]).toEqual({
      first_name: "Liam", last_name: "Carter", birth_year: 2013, position: "C", shoots: "L",
      jersey_number: 14, guardian_email: "sarah@example.com",
    });
    expect(rows[1].position).toBeNull();
    expect(rows[1].guardian_email).toBeNull();
  });

  it("skips bad rows and says which line", () => {
    const { rows, errors } = parseRoster("first_name,last_name,birth_year,position\nLiam,Carter,2013,C\nBad,Year,abc,C\nNo,Position,2013,QB\n");
    expect(rows).toHaveLength(1);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain("Line 3");
    expect(errors[1]).toContain("Line 4");
  });

  it("reports missing columns", () => {
    expect(parseRoster("name,year\nLiam,2013\n").errors[0]).toContain("first_name");
  });
});

describe("draftFromResults", () => {
  const lap = { drillName: "Timed full lap", unit: "s", lowerIsBetter: true };
  const shot = { drillName: "Shot accuracy (10 shots)", unit: "/10", lowerIsBetter: false };

  it("leads with the biggest improvement", () => {
    const points = draftFromResults({
      firstName: "Liam",
      results: [
        { ...lap, latest: 17.4, previous: 18.3, percentile: 72 },
        { ...shot, latest: 6, previous: 6, percentile: 40 },
      ],
    });
    expect(points[0]).toContain("Timed full lap: 17.4 s, 0.9 s better");
    expect(points.join(" ")).toContain("shot accuracy");
  });

  it("flags a result that got worse", () => {
    const points = draftFromResults({ firstName: "Liam", results: [{ ...lap, latest: 18.5, previous: 18.0, percentile: null }] });
    expect(points[0]).toContain("slipped from 18 to 18.5 s");
  });

  it("gives a baseline message for first results", () => {
    const points = draftFromResults({ firstName: "Liam", results: [{ ...lap, latest: 18, previous: null, percentile: null }] });
    expect(points).toEqual(["First results are in for Liam. These are the baseline to beat next time."]);
  });

  it("never returns more than three points, and none for no results", () => {
    expect(draftFromResults({ firstName: "Liam", results: [] })).toEqual([]);
    const many = draftFromResults({
      firstName: "Liam",
      results: [
        { ...lap, latest: 17, previous: 18, percentile: 90 },
        { ...shot, latest: 4, previous: 6, percentile: 20 },
        { drillName: "Crossover circuit", unit: "s", lowerIsBetter: true, latest: 13, previous: 13.5, percentile: 50 },
        { drillName: "Puck-handling slalom", unit: "s", lowerIsBetter: true, latest: 15, previous: 15, percentile: 10 },
      ],
    });
    expect(many.length).toBeLessThanOrEqual(3);
  });
});
