/** A completed comparison, aggregated by winner and loser. */
export interface Comparison {
  winner: string;
  loser: string;
  count: number;
}

export interface Rating {
  score: number;
  wins: number;
  matches: number;
}

export function winProbability(a: number, b: number): number {
  return 1 / (1 + Math.exp(b - a));
}

/**
 * Static Bradley–Terry MAP estimate with independent N(0, 1) priors.
 * The strictly convex negative log posterior has a finite, unique minimum
 * even for undefeated, unrated, and disconnected quotes. No old score is
 * used as an observation or prior.
 *
 * Coordinate-wise Newton updates use only each quote’s opponents.
 * The Gaussian prior keeps the fit finite, even with no losses or isolated items.
 */
export function fitRatings(
  ids: readonly string[],
  comparisons: readonly Comparison[],
): Map<string, Rating> {
  const keys = [...new Set(ids)].sort();
  const index = new Map(keys.map((id, i) => [id, i]));
  const n = keys.length;
  const wins = new Float64Array(n);
  const matches = new Float64Array(n);
  const edges = comparisons
    .flatMap(({ winner, loser, count }) => {
      const a = index.get(winner);
      const b = index.get(loser);
      if (
        a === undefined ||
        b === undefined ||
        a === b ||
        !Number.isSafeInteger(count) ||
        count <= 0
      )
        return [];
      wins[a] += count;
      matches[a] += count;
      matches[b] += count;
      return [{ a, b, count }];
    })
    .sort((x, y) => x.a - y.a || x.b - y.b || x.count - y.count);

  const scores = new Float64Array(n);
  const opponents: { index: number; count: number }[][] = keys.map(() => []);
  for (const { a, b, count } of edges) {
    opponents[a].push({ index: b, count });
    opponents[b].push({ index: a, count });
  }
  const rated = keys.map((_, i) => i).filter((i) => matches[i] > 0);

  // Cyclic coordinate ascent: each one-dimensional posterior is strictly
  // concave. Limit over-relaxed Newton steps to half a log-odds unit for stability.
  for (let sweep = 0; sweep < 10_000; sweep++) {
    let maxChange = 0;
    let sum = 0;
    for (const i of rated) {
      let gradient = scores[i] - wins[i];
      let curvature = 1; // N(0, 1) prior
      for (const opponent of opponents[i]) {
        const p = winProbability(scores[i], scores[opponent.index]);
        gradient += opponent.count * p;
        curvature += opponent.count * p * (1 - p);
      }
      const step = Math.max(-0.5, Math.min(0.5, (1.5 * gradient) / curvature));
      scores[i] -= step;
      maxChange = Math.max(maxChange, Math.abs(step));
      sum += scores[i];
    }

    // Shifting all rated quotes by the same amount preserves probabilities
    // and minimizes the prior penalty along this otherwise flat direction.
    const mean = sum / (rated.length || 1);
    for (const i of rated) scores[i] -= mean;
    if (Math.max(maxChange, Math.abs(mean)) < 1e-8) break;
  }

  return new Map(
    keys.map((id, i) => [
      id,
      {
        score: scores[i],
        wins: wins[i],
        matches: matches[i],
      },
    ]),
  );
}

/** Prefer close comparisons and quotes with fewer completed comparisons. */
export function pairQuality(a: Rating, b: Rating, average: number): number {
  const p = winProbability(a.score, b.score);
  const balance = 4 * p * (1 - p);
  const coverage =
    1 / (1 + (a.matches + b.matches) / (2 * Math.max(1, average)));
  return (balance + coverage) / 2;
}
