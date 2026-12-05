import LeaderboardEntry from "~/components/leaderboard-entry";
import { fetchQuotesIfStale } from "~/models/quote.server";
import { ratingSnapshot } from "~/models/rating-snapshot.server";
import type { Route } from "./+types/leaderboard";

export async function loader() {
  fetchQuotesIfStale();
  const quotes = await ratingSnapshot();
  quotes.sort(
    (a, b) =>
      b.score - a.score ||
      (a.messageId < b.messageId ? -1 : a.messageId > b.messageId ? 1 : 0),
  );
  const voteCount = quotes.reduce((sum, quote) => sum + quote.wins, 0);
  return { quotes, voteCount };
}

export default function Leaderboard({
  loaderData: { quotes, voteCount },
}: Route.ComponentProps) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-2xl text-white">
        Leaderboard (based on {voteCount} {voteCount === 1 ? "vote" : "votes"})
      </h1>
      <p className="text-sm text-gray-300">
        Ratings use all completed votes. A rating of zero represents a neutral
        quote; higher ratings indicate a greater predicted chance of winning.
        Unvoted quotes start at zero.
      </p>
      {quotes.length === 0 && (
        <p className="text-gray-300">No quotes have been imported yet.</p>
      )}
      {quotes.map((quote, index) => (
        <LeaderboardEntry
          key={quote.messageId}
          quote={quote}
          rank={index + 1}
        />
      ))}
    </div>
  );
}
