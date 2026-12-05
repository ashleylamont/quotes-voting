import { describe, expect, it } from "vitest";
import { fitRatings, pairQuality, winProbability } from "../app/models/ratings";

describe("static Bradley–Terry ratings", () => {
  it("starts unrated quotes at the prior mean", () => {
    expect(fitRatings(["a"], []).get("a")).toEqual({
      score: 0,
      wins: 0,
      matches: 0,
    });
  });

  it("fits the regularized posterior for one decisive vote", () => {
    const scores = fitRatings(
      ["a", "b"],
      [{ winner: "a", loser: "b", count: 1 }],
    );
    // The first derivative vanishes at s = logistic(-2s).
    expect(scores.get("a")?.score).toBeCloseTo(0.337416, 5);
    expect(scores.get("b")?.score).toBeCloseTo(-0.337416, 5);
    expect(scores.get("a")?.matches).toBe(1);
  });

  it("is independent of vote order and which side of the ballot wins", () => {
    const comparisons = [
      { winner: "a", loser: "b", count: 9 },
      { winner: "b", loser: "c", count: 4 },
      { winner: "c", loser: "a", count: 2 },
      { winner: "a", loser: "b", count: 3 },
    ];
    expect(fitRatings(["a", "b", "c"], comparisons)).toEqual(
      fitRatings(["c", "b", "a"], [...comparisons].reverse()),
    );
  });

  it("keeps undefeated, disconnected and unvoted quotes finite", () => {
    const ratings = fitRatings(
      ["a", "b", "c", "d", "e"],
      [
        { winner: "a", loser: "b", count: 10_000 },
        { winner: "c", loser: "d", count: 20 },
        { winner: "d", loser: "c", count: 20 },
      ],
    );
    expect(ratings.get("a")!.score).toBeGreaterThan(0);
    expect(ratings.get("b")!.score).toBeLessThan(0);
    expect(ratings.get("c")!.score).toBeCloseTo(0);
    expect(ratings.get("d")!.score).toBeCloseTo(0);
    expect(ratings.get("e")!.score).toBe(0);
    for (const rating of ratings.values())
      expect(Number.isFinite(rating.score)).toBe(true);
  });

  it("ignores invalid and self comparisons", () => {
    expect(
      fitRatings(
        ["a", "b"],
        [
          { winner: "a", loser: "missing", count: 10 },
          { winner: "a", loser: "a", count: 5 },
          { winner: "a", loser: "b", count: -1 },
        ],
      ),
    ).toEqual(fitRatings(["a", "b"], []));
  });

  it("prefers balanced pairs and underrepresented quotes", () => {
    const fresh = { score: 0, matches: 0, wins: 0 };
    const popular = { score: 0, matches: 20, wins: 10 };
    expect(pairQuality(fresh, fresh, 10)).toBeGreaterThan(
      pairQuality(popular, popular, 10),
    );
    expect(pairQuality(fresh, fresh, 10)).toBeGreaterThan(
      pairQuality(fresh, { ...fresh, score: 3 }, 10),
    );
    expect(winProbability(0, 0)).toBe(0.5);
  });
});

it("converges on a narrow comparison graph with heavily repeated votes", () => {
  const ids = Array.from({ length: 100 }, (_, index) => String(index));
  const comparisons = ids.slice(1).flatMap((id, index) => [
    { winner: ids[index], loser: id, count: 1000 },
    { winner: id, loser: ids[index], count: 150 },
  ]);
  const ratings = fitRatings(ids, comparisons);
  // At an optimum, the gradient of the specified Gaussian-prior objective
  // vanishes for each quote, even when most comparisons are local.
  const gradient = new Map(ids.map((id) => [id, ratings.get(id)!.score]));
  for (const { winner, loser, count } of comparisons) {
    const residual =
      count *
      winProbability(ratings.get(loser)!.score, ratings.get(winner)!.score);
    gradient.set(winner, gradient.get(winner)! - residual);
    gradient.set(loser, gradient.get(loser)! + residual);
  }
  expect(Math.max(...Array.from(gradient.values(), Math.abs))).toBeLessThan(
    0.0001,
  );
});
