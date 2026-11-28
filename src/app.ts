import { Hono, type Context, type Next } from "hono";
import { cors } from "hono/cors";
import { ApiError, errors } from "./core/errors";
import { verifyClient } from "./middleware/auth";
import { detectBuild } from "./middleware/version";
import authRoutes from "./routes/auth";
import chatRoutes from "./routes/chat";
import cloudstorageRoutes from "./routes/cloudstorage";
import contentRoutes from "./routes/content";
import discoveryRoutes from "./routes/discovery";
import friendsRoutes from "./routes/friends";
import gameserverRoutes from "./routes/gameservers";
import launcherRoutes from "./routes/launcher";
import lobbyRoutes from "./routes/lobby";
import matchmakingRoutes from "./routes/matchmaking";
import mcpRoutes from "./routes/mcp";
import partyRoutes from "./routes/party";
import servicesRoutes from "./routes/services";
import storefrontRoutes from "./routes/storefront";
import timelineRoutes from "./routes/timeline";
import { logger } from "./utils/logger";

const PUBLIC_FORTNITE_PATHS = [
  /^\/fortnite\/api\/cloudstorage\/system/,
  /^\/fortnite\/api\/(v2\/)?versioncheck/,
  /^\/fortnite\/api\/version$/,
];

async function logRequests(c: Context, next: Next) {
  const started = performance.now();
  await next();
  logger.request({ method: c.req.method, path: c.req.path, status: c.res.status, ms: performance.now() - started, version: c.get("build")?.version });
}

async function requireFortniteAuth(c: Context, next: Next) {
  if (PUBLIC_FORTNITE_PATHS.some((pattern) => pattern.test(c.req.path))) return next();
  return verifyClient(c, next);
}

function sendError(c: Context, error: ApiError) {
  c.header("X-Epic-Error-Name", error.errorCode);
  c.header("X-Epic-Error-Code", String(error.numericErrorCode));
  return c.json(error.toJSON(), error.status);
}

export function createApp() {
  const app = new Hono();

  app.use("*", cors());
  app.use("*", detectBuild);
  app.use("*", logRequests);

  app.use("/fortnite/api/*", requireFortniteAuth);
  app.use("/friends/api/*", verifyClient);
  app.use("/party/api/*", verifyClient);
  app.use("/links/api/*", verifyClient);

  for (const routes of [
    authRoutes,
    servicesRoutes,
    launcherRoutes,
    gameserverRoutes,
    contentRoutes,
    cloudstorageRoutes,
    mcpRoutes,
    chatRoutes,
    storefrontRoutes,
    timelineRoutes,
    matchmakingRoutes,
    lobbyRoutes,
    friendsRoutes,
    partyRoutes,
    discoveryRoutes,
  ]) {
    app.route("/", routes);
  }

  app.notFound((c) => {
    logger.warn("Unhandled route", `${c.req.method} ${c.req.path}`);
    return sendError(c, errors.notFound());
  });

  app.onError((error, c) => {
    if (error instanceof ApiError) return sendError(c, error);
    logger.error("Unhandled error", error.stack ?? error.message);
    return sendError(c, errors.serverError());
  });

  return app;
}
