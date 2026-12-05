import {
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";
import "./tailwind.css";

export function meta() {
  return [
    { title: "CSSA Quotes" },
    { name: "description", content: "Vote for your favourite CSSA quotes." },
  ];
}

export function headers() {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy":
      "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; img-src 'self' data:",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  };
}

export default function App() {
  return (
    <html lang="en" className="h-full">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="flex min-h-screen flex-col bg-gray-800">
        <nav className="flex flex-wrap items-center justify-center gap-8 bg-gray-800 p-4 text-2xl text-white">
          <strong>CSSA Quotes</strong>
          <Link to="/leaderboard" className="hover:underline">
            Leaderboard
          </Link>
          <Link to="/vote" className="hover:underline">
            Vote
          </Link>
        </nav>
        <main className="mx-auto w-full max-w-7xl p-4">
          <Outlet />
        </main>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}
