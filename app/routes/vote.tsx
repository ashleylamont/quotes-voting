import {
  Form,
  Link,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type HeadersFunction,
} from "react-router";

import QuotesEmbed from "~/components/quotes-embed";
import { loadBallot, resolveMatch } from "~/models/match.server";

export const headers: HeadersFunction = ({ parentHeaders }) => {
  const headers = new Headers(parentHeaders);
  headers.set("Cache-Control", "private, no-store");
  return headers;
};

export function loader({ request }: LoaderFunctionArgs) {
  return loadBallot(request);
}

export function action({ request }: ActionFunctionArgs) {
  return resolveMatch(request);
}

export default function Vote({
  loaderData: match,
}: import("./+types/vote").Route.ComponentProps) {
  const navigation = useNavigation();
  return (
    <div className="flex flex-col items-center justify-center gap-4 p-4">
      <h1 className="text-2xl text-white">Vote for your favourite quote</h1>
      {match.matchId ? (
        <Form
          className="container grid grid-cols-1 gap-6 lg:grid-cols-2"
          action="/vote"
          method="post"
        >
          <input type="hidden" name="matchId" value={match.matchId} />
          {match.quotes.map((quote) => (
            <QuotesEmbed
              key={quote.messageId}
              quote={quote}
              disabled={navigation.state !== "idle"}
            />
          ))}
        </Form>
      ) : (
        <p className="text-gray-300">
          At least two quotes are needed to vote.{" "}
          <Link className="underline" to="/vote" reloadDocument>
            Check again
          </Link>
          .
        </p>
      )}
    </div>
  );
}
