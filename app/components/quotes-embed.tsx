import type { RatedQuote } from "~/models/rating-snapshot.server";
import { QuoteContent } from "./quote-content";

export default function QuotesEmbed({
  quote,
  disabled,
}: {
  quote: RatedQuote;
  disabled: boolean;
}) {
  return (
    <article className="flex flex-1 flex-col justify-between gap-4 overflow-x-auto rounded-md border-l-4 bg-gray-700 p-4 text-left shadow-lg">
      <QuoteContent quote={quote} />
      <button
        className="rounded-md bg-gray-600 px-4 py-2 text-white hover:bg-gray-500 disabled:opacity-50"
        name="winningQuote"
        type="submit"
        value={quote.messageId}
        disabled={disabled}
      >
        Vote for this quote
      </button>
    </article>
  );
}
