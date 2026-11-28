import { Hono, type Context } from "hono";
import { remoteAddress } from "../core/address";
import { matchmakerServiceUrl } from "../config";
import { errors } from "../core/errors";
import { requireAccountAccess } from "../middleware/auth";
import { hostedSessionJson, hostedSessions, type HostedSession } from "../matchmaking/hosted";
import {
  createTicket,
  findPlayerSessions,
  parseBucket,
  searchHostedSessions,
  sessionKey,
  sessionView,
} from "../matchmaking/service";
import { logger } from "../utils/logger";

const app = new Hono();

const BUILD_COOKIE = "currentbuildUniqueId";
const SESSIONS = "/fortnite/api/matchmaking/session";

function buildIdFromCookie(cookie: string | undefined): string | undefined {
  return cookie?.match(new RegExp(`${BUILD_COOKIE}=([^;]+)`))?.[1];
}

async function jsonBody(c: Context): Promise<unknown> {
  return c.req.json().catch(() => ({}));
}

function hosted(c: Context): HostedSession {
  const session = hostedSessions.get(c.req.param("sessionId") ?? "");
  if (!session) throw errors.notFound();
  return session;
}

function asHost(c: Context): HostedSession {
  const session = hosted(c);
  if (session.hostAccountId && c.get("accountId") !== session.hostAccountId) throw errors.forbidden("This session belongs to another gameserver");
  return session;
}

function playerLists(session: HostedSession) {
  return {
    publicPlayers: [...session.publicPlayers],
    privatePlayers: [...session.privatePlayers],
    openPublicPlayers: session.openPublicPlayers,
    openPrivatePlayers: session.openPrivatePlayers,
  };
}

app.get("/fortnite/api/game/v2/matchmakingservice/ticket/player/:accountId", (c) => {
  const accountId = c.req.param("accountId");
  const denied = requireAccountAccess(c, accountId);
  if (denied) return denied;

  const build = c.get("build");
  const bucket = parseBucket(c.req.query("bucketId"), String(build.changelist));
  const partyPlayerIds = (c.req.query("partyPlayerIds") ?? "").split(",").filter(Boolean);
  const ticket = createTicket(accountId, partyPlayerIds, bucket, c.req.query("player.platform") ?? build.platform);

  c.header("Set-Cookie", `${BUILD_COOKIE}=${bucket.buildUniqueId}; Path=/`);
  return c.json({
    serviceUrl: matchmakerServiceUrl(),
    ticketType: "mms-player",
    payload: ticket.ticketId,
    signature: "versa",
  });
});

app.get("/fortnite/api/game/v2/matchmaking/account/:accountId/session/:sessionId", (c) => {
  const sessionId = c.req.param("sessionId");
  return c.json({ accountId: c.req.param("accountId"), sessionId, key: sessionKey(sessionId) });
});

app.get(`${SESSIONS}/findPlayer/:accountId`, (c) => c.json(findPlayerSessions(c.req.param("accountId"))));

app.post(`${SESSIONS}/matchMakingRequest`, async (c) => {
  const body = await jsonBody(c);
  return c.json(searchHostedSessions(body && typeof body === "object" ? (body as Record<string, unknown>) : {}));
});

app.post(SESSIONS, async (c) => {
  const session = hostedSessions.create(await jsonBody(c), remoteAddress(c), c.get("accountId") ?? "");
  logger.mm("Gameserver session", `${session.id} at ${session.serverAddress}:${session.serverPort}`);
  return c.json(hostedSessionJson(session));
});

app.get(`${SESSIONS}/:sessionId`, (c) => {
  const fallback = buildIdFromCookie(c.req.header("cookie")) ?? String(c.get("build").changelist);
  return c.json(sessionView(c.req.param("sessionId"), fallback));
});

app.put(`${SESSIONS}/:sessionId`, async (c) => {
  const session = asHost(c);
  return c.json(hostedSessionJson(hostedSessions.update(session.id, await jsonBody(c))!));
});

app.delete(`${SESSIONS}/:sessionId`, (c) => {
  const session = asHost(c);
  hostedSessions.remove(session.id);
  logger.mm("Gameserver session ended", session.id);
  return c.body(null, 204);
});

app.post(`${SESSIONS}/:sessionId/heartbeat`, (c) => {
  hostedSessions.heartbeat(asHost(c).id);
  return c.body(null, 204);
});

app.post(`${SESSIONS}/:sessionId/start`, (c) => {
  hostedSessions.setStarted(asHost(c).id, true);
  return c.body(null, 204);
});

app.post(`${SESSIONS}/:sessionId/stop`, (c) => {
  hostedSessions.setStarted(asHost(c).id, false);
  return c.body(null, 204);
});

app.post(`${SESSIONS}/:sessionId/players`, async (c) => {
  const session = asHost(c);
  return c.json(playerLists(hostedSessions.addPlayers(session.id, await jsonBody(c))!));
});

app.delete(`${SESSIONS}/:sessionId/players`, async (c) => {
  const session = asHost(c);
  return c.json(playerLists(hostedSessions.removePlayers(session.id, await jsonBody(c))!));
});

app.post(`${SESSIONS}/:sessionId/join`, (c) => c.body(null, 204));
app.post(`${SESSIONS}/:sessionId/invite`, (c) => c.body(null, 204));

export default app;
