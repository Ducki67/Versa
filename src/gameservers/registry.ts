import { config } from "../config";
import { nowIso } from "../core/ids";
import { hostedSessions } from "../matchmaking/hosted";
import { logger } from "../utils/logger";

export const HEARTBEAT_INTERVAL_MS = 30_000;
const STALE_AFTER_MS = 2 * HEARTBEAT_INTERVAL_MS + 15_000;
const DEFAULT_MAX_PLAYERS = 100;

export type GameserverStatus = "ready" | "busy";

export interface Endpoint {
  host: string;
  port: number;
  maxPlayers: number;
}

export interface Registration {
  host: string;
  port: number;
  playlist?: string;
  region?: string;
  maxPlayers?: number;
  status?: GameserverStatus;
}

interface Gameserver extends Endpoint {
  id: string;
  playlist?: string;
  region?: string;
  sessionId?: string;
  registeredAt: string;
  lastHeartbeat: number;
}

const servers = new Map<string, Gameserver>();

export function serverId(endpoint: { host: string; port: number }): string {
  return `${endpoint.host}:${endpoint.port}`.toLowerCase();
}

export function usesRegisteredServers(): boolean {
  return config.gameserverPort === null;
}

export function isValidPort(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 65535;
}

function prune(now = Date.now()) {
  for (const [id, server] of servers) {
    if (now - server.lastHeartbeat <= STALE_AFTER_MS) continue;
    servers.delete(id);
    logger.warn("Gameserver timed out", id);
  }
}

const EXTERNAL_MATCH = "external";

function sessionAfter(status: GameserverStatus | undefined, current: string | undefined): string | undefined {
  if (status === "ready") return undefined;
  if (status === "busy") return current ?? EXTERNAL_MATCH;
  return current;
}

export function register(registration: Registration) {
  prune();
  const id = serverId(registration);
  const previous = servers.get(id);
  const server: Gameserver = {
    id,
    host: registration.host,
    port: registration.port,
    playlist: registration.playlist ?? previous?.playlist,
    region: registration.region ?? previous?.region,
    maxPlayers: registration.maxPlayers ?? previous?.maxPlayers ?? DEFAULT_MAX_PLAYERS,
    sessionId: sessionAfter(registration.status, previous?.sessionId),
    registeredAt: previous?.registeredAt ?? nowIso(),
    lastHeartbeat: Date.now(),
  };
  servers.set(id, server);
  if (!previous) logger.mm("Gameserver registered", `${id}${server.playlist ? ` (${server.playlist})` : ""}`);
  else if (previous.sessionId && !server.sessionId) logger.mm("Gameserver ready", id);
  return describe(server);
}

export function unregister(endpoint: { host: string; port: number }): boolean {
  const id = serverId(endpoint);
  const removed = servers.delete(id);
  if (removed) logger.mm("Gameserver removed", id);
  return removed;
}

function describe(server: Gameserver) {
  return {
    id: server.id,
    host: server.host,
    port: server.port,
    playlist: server.playlist ?? null,
    region: server.region ?? null,
    maxPlayers: server.maxPlayers,
    status: server.sessionId ? "busy" : "ready",
    sessionId: server.sessionId ?? null,
    registeredAt: server.registeredAt,
    lastHeartbeat: new Date(server.lastHeartbeat).toISOString(),
  };
}

export function listServers() {
  prune();
  return [...servers.values()].map(describe);
}

function accepts(server: Gameserver, playlist: string, region: string): boolean {
  if (server.playlist && server.playlist.toLowerCase() !== playlist.toLowerCase()) return false;
  if (server.region && server.region.toLowerCase() !== region.toLowerCase()) return false;
  return true;
}

function staticServer(): Endpoint | undefined {
  return config.gameserverPort === null ? undefined : { host: config.gameserverHost, port: config.gameserverPort, maxPlayers: DEFAULT_MAX_PLAYERS };
}

export function findServer(playlist: string, region: string): Endpoint | undefined {
  const fixed = staticServer();
  if (fixed) return fixed;
  prune();
  const server = [...servers.values()].find((candidate) => !candidate.sessionId && accepts(candidate, playlist, region));
  return server ? { host: server.host, port: server.port, maxPlayers: server.maxPlayers } : undefined;
}

export function reserveServer(endpoint: Endpoint, sessionId: string) {
  const server = servers.get(serverId(endpoint));
  if (!server) return;
  server.sessionId = sessionId;
  logger.mm("Gameserver claimed", `${server.id} -> ${sessionId}`);
}

export function stillHosts(endpoint: Endpoint, sessionId: string): boolean {
  if (staticServer()) return true;
  prune();
  return servers.get(serverId(endpoint))?.sessionId === sessionId;
}

hostedSessions.onChange((session, change) => {
  if (!usesRegisteredServers() || !session.serverPort) return;
  const endpoint = { host: session.serverAddress, port: session.serverPort };
  if (change === "removed") {
    unregister(endpoint);
    return;
  }
  const attributes = session.attributes;
  register({
    ...endpoint,
    playlist: typeof attributes.PLAYLISTNAME_s === "string" ? attributes.PLAYLISTNAME_s : undefined,
    region: typeof attributes.REGION_s === "string" ? attributes.REGION_s : undefined,
    maxPlayers: session.maxPublicPlayers || undefined,
    status: change === "created" ? "ready" : session.started ? "busy" : undefined,
  });
});
