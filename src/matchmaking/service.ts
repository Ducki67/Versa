import crypto from "crypto";
import { config } from "../config";
import { newId, nowIso } from "../core/ids";
import { findServer, reserveServer, stillHosts, type Endpoint } from "../gameservers/registry";
import { parseBucket, type Bucket } from "./buckets";
import { hostedSessionJson, hostedSessions } from "./hosted";

export { parseBucket, type Bucket } from "./buckets";

const TICKET_LIFETIME_MS = 5 * 60_000;
const SESSION_LIFETIME_MS = 6 * 60 * 60_000;
const MAX_PLAYERS = 100;

export interface Ticket {
  ticketId: string;
  accountId: string;
  partyPlayerIds: string[];
  bucket: Bucket;
  platform: string;
  createdAt: number;
}

export interface GameSession {
  sessionId: string;
  bucket: Bucket;
  players: Set<string>;
  server: Endpoint;
  createdAt: number;
  started: boolean;
}

const tickets = new Map<string, Ticket>();
const sessions = new Map<string, GameSession>();
const openSessionByBucket = new Map<string, string>();
const waiting = new Map<string, number>();

function bucketKey(bucket: Bucket): string {
  return `${bucket.buildUniqueId}:${bucket.region}:${bucket.playlist}`.toLowerCase();
}

function prune(now = Date.now()) {
  for (const [ticketId, ticket] of tickets) {
    if (now - ticket.createdAt > TICKET_LIFETIME_MS) tickets.delete(ticketId);
  }
  for (const [sessionId, session] of sessions) {
    if (now - session.createdAt <= SESSION_LIFETIME_MS) continue;
    sessions.delete(sessionId);
    const key = bucketKey(session.bucket);
    if (openSessionByBucket.get(key) === sessionId) openSessionByBucket.delete(key);
  }
}

export function createTicket(accountId: string, partyPlayerIds: string[], bucket: Bucket, platform: string): Ticket {
  prune();
  const ticket: Ticket = { ticketId: newId(), accountId, partyPlayerIds: partyPlayerIds.length ? partyPlayerIds : [accountId], bucket, platform, createdAt: Date.now() };
  tickets.set(ticket.ticketId, ticket);
  return ticket;
}

export function takeTicket(ticketId: string): Ticket | undefined {
  const ticket = tickets.get(ticketId);
  if (ticket) tickets.delete(ticketId);
  return ticket;
}

function canJoin(session: GameSession, partySize: number): boolean {
  if (session.started) return false;
  if (session.players.size + partySize > Math.min(session.server.maxPlayers, MAX_PLAYERS)) return false;
  return stillHosts(session.server, session.sessionId);
}

export function assignSession(ticket: Ticket): GameSession | undefined {
  const key = bucketKey(ticket.bucket);
  const openId = openSessionByBucket.get(key);
  let session = openId ? sessions.get(openId) : undefined;
  if (!session || !canJoin(session, ticket.partyPlayerIds.length)) {
    const server = findServer(ticket.bucket.playlist, ticket.bucket.region);
    if (!server) return undefined;
    const hosted = hostedSessions.atEndpoint(server.host, server.port);
    const sessionId = hosted && !hosted.started && !sessions.has(hosted.id) ? hosted.id : newId();
    reserveServer(server, sessionId);
    session = { sessionId, bucket: ticket.bucket, players: new Set(), server, createdAt: Date.now(), started: false };
    sessions.set(sessionId, session);
    openSessionByBucket.set(key, sessionId);
  }
  for (const playerId of ticket.partyPlayerIds) session.players.add(playerId);
  return session;
}

export function queueWaiting(bucket: Bucket, delta: number): number {
  const key = bucketKey(bucket);
  const count = Math.max(0, (waiting.get(key) ?? 0) + delta);
  if (count === 0) waiting.delete(key);
  else waiting.set(key, count);
  return count;
}

export function sessionKey(sessionId: string): string {
  return crypto.createHash("sha256").update(`versa-session:${sessionId}`).digest("base64");
}

export function sessionView(sessionId: string, fallbackBuildId: string) {
  const hosted = hostedSessions.get(sessionId);
  if (hosted) return hostedSessionJson(hosted);
  const session = sessions.get(sessionId);
  const bucket = session?.bucket ?? parseBucket(undefined, fallbackBuildId);
  const players = session ? [...session.players] : [];
  const capacity = Math.min(session?.server.maxPlayers ?? MAX_PLAYERS, MAX_PLAYERS);
  const serverName = `[DS]${config.name.toLowerCase()}-${bucket.region.toLowerCase()}`;
  return {
    id: sessionId,
    ownerId: newId().toUpperCase(),
    ownerName: serverName,
    serverName,
    serverAddress: session?.server.host ?? config.gameserverHost,
    serverPort: session?.server.port ?? config.gameserverPort ?? 0,
    maxPublicPlayers: capacity,
    openPublicPlayers: Math.max(0, capacity - players.length),
    maxPrivatePlayers: 0,
    openPrivatePlayers: 0,
    attributes: {
      REGION_s: bucket.region,
      GAMEMODE_s: "FORTATHENA",
      ALLOWBROADCASTING_b: true,
      SUBREGION_s: bucket.region,
      DCID_s: `${config.name.toUpperCase()}-${bucket.region}`,
      tenant_s: "Fortnite",
      MATCHMAKINGPOOL_s: "Any",
      STORMSHIELDDEFENSETYPE_i: 0,
      HOTFIXVERSION_i: 0,
      PLAYLISTNAME_s: bucket.playlist,
      SESSIONKEY_s: newId().toUpperCase(),
      TENANT_s: "Fortnite",
      BEACONPORT_i: 15009,
    },
    publicPlayers: [],
    privatePlayers: [],
    totalPlayers: players.length,
    allowJoinInProgress: false,
    shouldAdvertise: false,
    isDedicated: false,
    usesStats: false,
    allowInvites: false,
    usesPresence: false,
    allowJoinViaPresence: true,
    allowJoinViaPresenceFriendsOnly: false,
    buildUniqueId: bucket.buildUniqueId,
    lastUpdated: nowIso(),
    started: false,
  };
}

export function findPlayerSessions(accountId: string) {
  return hostedSessions.list()
    .filter((session) => session.started && [...session.publicPlayers, ...session.privatePlayers].includes(accountId))
    .map(hostedSessionJson);
}

export function searchHostedSessions(criteria: Record<string, unknown>) {
  const buildUniqueId = typeof criteria.buildUniqueId === "string" ? criteria.buildUniqueId : undefined;
  const wantsEmpty = criteria.maxCurrentPlayers === 0;
  return hostedSessions.list()
    .filter((session) => !session.started && session.openPublicPlayers > 0)
    .filter((session) => !buildUniqueId || session.buildUniqueId === buildUniqueId)
    .filter((session) => !wantsEmpty || session.publicPlayers.length + session.privatePlayers.length === 0)
    .map(hostedSessionJson);
}
