import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/index.ts"),
  route("vote", "routes/vote.tsx"),
  route("leaderboard", "routes/leaderboard.tsx"),
  route("healthcheck", "routes/healthcheck.ts"),
] satisfies RouteConfig;
