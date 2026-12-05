import ReactMarkdown from "react-markdown";
import type { RatedQuote } from "~/models/rating-snapshot.server";

/** An imported quote is untrusted content, not active links or remote media. */
export function QuoteContent({
  quote,
}: {
  quote: Pick<RatedQuote, "message" | "quotee" | "timestamp">;
}) {
  return (
    <div className="break-words text-white">
      <ReactMarkdown
        skipHtml
        disallowedElements={["img", "a", "input"]}
        unwrapDisallowed
      >
        {quote.message}
      </ReactMarkdown>
      <p className="text-sm text-gray-300">
        Quote of {quote.quotee ?? "Unknown"}
      </p>
      <p className="text-xs text-gray-300">
        {new Date(quote.timestamp).toDateString()}
      </p>
    </div>
  );
}
