import { Hono, type Context, type Next } from "hono";
import { config } from "../config";
import { ApiError, errors } from "../core/errors";
import {
  HEARTBEAT_INTERVAL_MS,
  isValidPort,
  listServers,
  register,
  unregister,
  usesRegisteredServers,
  type GameserverStatus,
  type Registration,
} from "../gameservers/registry";

const app = new Hono();

const ROUTE = "/versa/gameservers/port";
const STATUSES: GameserverStatus[] = ["ready", "busy"];

function forbidden() {
  return new ApiError(403, "errors.com.versa.gameservers.invalid_secret", "Invalid gameserver secret", 1023);
}

async function requireSecret(c: Context, next: Next) {
  if (config.gameserverSecret) {
    const header = c.req.header("authorization") ?? "";
    const secret = header.replace(/^bearer\s+/i, "").trim();
    if (secret !== config.gameserverSecret) throw forbidden();
  }
  await next();
}

function requireRegisteredMode() {
  if (!usesRegisteredServers()) throw errors.badRequest("GAMESERVER_IP has a fixed port, set it to host:{port} to let gameservers register");
}

async function readBody(c: Context): Promise<Record<string, unknown>> {
  const query = c.req.query();
  const raw = (await c.req.text()).trim();
  if (!raw) return { ...query };
  if (/^\d+$/.test(raw)) return { ...query, port: raw };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return { ...query, ...(parsed as Record<string, unknown>) };
  } catch {
    throw errors.badRequest("Body must be JSON or a port number");
  }
  throw errors.badRequest("Body must be a JSON object");
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function parseEndpoint(body: Record<string, unknown>) {
  const port = Number(body.port);
  if (!isValidPort(port)) throw errors.badRequest("Expected a port between 1 and 65535");
  return { host: optionalText(body.host) ?? config.gameserverHost, port };
}

function parseRegistration(body: Record<string, unknown>): Registration {
  const registration: Registration = { ...parseEndpoint(body), playlist: optionalText(body.playlist), region: optionalText(body.region) };
  if (body.maxPlayers !== undefined) {
    const maxPlayers = Number(body.maxPlayers);
    if (!Number.isInteger(maxPlayers) || maxPlayers < 1) throw errors.badRequest("maxPlayers must be a positive whole number");
    registration.maxPlayers = maxPlayers;
  }
  if (body.status !== undefined) {
    const status = String(body.status).toLowerCase() as GameserverStatus;
    if (!STATUSES.includes(status)) throw errors.badRequest(`status must be one of ${STATUSES.join(", ")}`);
    registration.status = status;
  }
  return registration;
}

app.use(ROUTE, requireSecret);

app.get(ROUTE, (c) =>
  c.json({
    experimental: true,
    mode: usesRegisteredServers() ? "registered" : "fixed",
    heartbeatIntervalSec: HEARTBEAT_INTERVAL_MS / 1000,
    servers: usesRegisteredServers() ? listServers() : [{ host: config.gameserverHost, port: config.gameserverPort, status: "ready" }],
  }),
);

app.post(ROUTE, async (c) => {
  requireRegisteredMode();
  const server = register(parseRegistration(await readBody(c)));
  return c.json({ ...server, heartbeatIntervalSec: HEARTBEAT_INTERVAL_MS / 1000 });
});

app.delete(ROUTE, async (c) => {
  requireRegisteredMode();
  if (!unregister(parseEndpoint(await readBody(c)))) throw errors.notFound();
  return c.body(null, 204);
});

export default app;
