# Static rating model

## Model and evidence

A completed match contributes one observed preference from its winner to its loser. A match counts only if both distinct quotes exist, `completedAt` and `winnerMessageId` are set, and the winner is one of the two participants.

The objective minimized is:

```text
L(s) = sum_{(w,l)} count(w,l) * log(1 + exp(s_l - s_w))
       + 0.5 * sum_i s_i^2
```

This is the negative log posterior under Bradley–Terry paired comparisons and independent N(0, 1) priors. It fits all scores simultaneously. The penalty is fixed, not derived from the previous OpenSkill scores. Scores are log-strengths; they are not posterior means or confidence intervals. More evidence can overcome prior shrinkage. A match's time is not an input, so preference drift over time is intentionally not modelled.

Strict convexity yields a unique finite regularized optimum. The solver uses coordinate-wise Newton updates with bounded steps, visiting each quote’s opponents rather than allocating a dense Hessian. SQLite aggregates identical comparisons. Iterations stop when score changes are negligible or a fixed sweep limit is reached.

An in-process snapshot cache coalesces concurrent reads and keeps the fit until the single app writer records a completed vote or imports changed quotes. Those writes invalidate it immediately; the next read recomputes once. Presenting an unfinished match does not invalidate the cache or affect the fit. Restart the app after external database changes (including an import run from a separate process). Historical completed matches and archived OpenSkill ratings are not mutated.

## Why not Whole-History Rating?

WHR typically represents time-varying skill over player histories; our quotes are fixed items, and the intent is to rank the full history without order-dependent updates. Static BT is simpler and avoids creating a time-varying state per vote. Synthetic benchmarks on Node 24.14.1 on the development host (fit only, excluding SQLite query and serialization, one warm process):

| Quotes |   Votes | Distinct directed pairs | Fit time |
| -----: | ------: | ----------------------: | -------: |
|    200 |  10,000 |                   8,440 |    28 ms |
|  1,000 |  50,000 |                  48,332 |   101 ms |
|  5,000 | 250,000 |                 248,315 |   588 ms |

The simpler solver agreed with the original sparse Newton solver to within 4e-9 log-strength points on these examples. The maximum absolute posterior gradient was below 6e-8. Real deployment timing will depend on the actual comparison graph and CPU. These results support static BT for the expected small quote collection; monitor fit latency on the real database. For substantially larger collections, prefer fitting the same static model asynchronously in a worker and caching a versioned snapshot before considering a time-varying WHR model.

## Historical evidence and migration

The old OpenSkill `mu` and `sigma` columns are archived in place, including for rollback. They do not seed the posterior, because doing so would count past wins twice. New quotes receive legacy-neutral placeholders solely to satisfy the old table schema. Existing valid votes are all included; incomplete or invalid match records remain in the database but do not influence rankings or coverage.

There is no additional schema migration. The existing `Match.id` identifies pending matches and the signed session cookie binds the vote to that match. A conditional update completes it once. The timestamp adapter deliberately uses epoch milliseconds to be compatible with the previous Prisma SQLite engine.
