import { winProbability } from "~/models/ratings";
import type { RatedQuote } from "~/models/rating-snapshot.server";
import { QuoteContent } from "./quote-content";

export default function LeaderboardEntry({
  quote,
  rank,
}: {
  quote: RatedQuote;
  rank: number;
}) {
  return (
    <div className="flex items-start rounded-md border-l-4 bg-gray-700 p-4 shadow-lg">
      <div className="mr-4 shrink-0">
        <span className="text-xl font-bold text-white">{rank}</span>
      </div>
      <div className="flex-1 overflow-x-auto">
        <QuoteContent quote={quote} />
        <p className="text-xs text-gray-300">
          {quote.matches === 0 ? (
            "Unrated · no completed matches"
          ) : (
            <>
              Picked in {quote.wins} out of {quote.matches} completed matches ·
              Rating {quote.score.toFixed(2)} ·{" "}
              {Math.round(winProbability(quote.score, 0) * 100)}% estimated win
              chance against a neutral quote
            </>
          )}
        </p>
      </div>
    </div>
  );
}
