import type { ServerWebSocket } from "bun";
import { newId } from "../core/ids";
import { assignSession, queueWaiting, takeTicket, type GameSession, type Ticket } from "../matchmaking/service";
import { logger } from "../utils/logger";
import { upgradeHeaders, xmppClose, xmppMessage, xmppOpen, xmppSocketData, type XmppSocket, type XmppSocketData } from "../xmpp/server";

interface MatchmakerSocketData {
  kind: "mm";
  ticket: Ticket;
  closed: boolean;
}

type SocketData = MatchmakerSocketData | XmppSocketData;
type MatchmakerSocket = ServerWebSocket<SocketData>;

const STEP_DELAY_MS = 600;
const SERVER_POLL_MS = 1000;
const QUEUE_UPDATE_MS = 5000;
const CLOSE_AFTER_PLAY_MS = 500;
const NORMAL_CLOSURE = 1000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function ticketIdFrom(authorization: string | null): string | undefined {
  const parts = (authorization ?? "").trim().split(/\s+/);
  return parts[0]?.toLowerCase() === "epic-signed" ? parts[2] : undefined;
}

function isOpen(ws: MatchmakerSocket): boolean {
  return ws.readyState === WebSocket.OPEN && !(ws.data.kind === "mm" && ws.data.closed);
}

function send(ws: MatchmakerSocket, name: string, payload: Record<string, unknown>): boolean {
  if (!isOpen(ws)) return false;
  ws.send(JSON.stringify({ payload, name }));
  return true;
}

function queuedPayload(ticket: Ticket, queuedPlayers: number, waitedMs: number) {
  return { ticketId: ticket.ticketId, queuedPlayers, estimatedWaitSec: Math.max(0, Math.round(waitedMs / 1000)), status: {}, state: "Queued" };
}

async function waitForSession(ws: MatchmakerSocket, ticket: Ticket): Promise<GameSession | undefined> {
  let session = assignSession(ticket);
  if (session) return session;
  const queued = queueWaiting(ticket.bucket, ticket.partyPlayerIds.length);
  logger.mm("Waiting for a gameserver", `${ticket.accountId} (${ticket.bucket.playlist}, ${ticket.bucket.region})`);
  const started = Date.now();
  let lastUpdate = started;
  try {
    while (!session) {
      await sleep(SERVER_POLL_MS);
      if (!isOpen(ws)) return undefined;
      session = assignSession(ticket);
      if (!session && Date.now() - lastUpdate >= QUEUE_UPDATE_MS) {
        lastUpdate = Date.now();
        send(ws, "StatusUpdate", queuedPayload(ticket, queued, lastUpdate - started));
      }
    }
    return session;
  } finally {
    queueWaiting(ticket.bucket, -ticket.partyPlayerIds.length);
  }
}

async function queue(ws: MatchmakerSocket, ticket: Ticket) {
  const partySize = ticket.partyPlayerIds.length;
  const steps: Array<[string, Record<string, unknown>]> = [
    ["StatusUpdate", { state: "Connecting" }],
    ["StatusUpdate", { totalPlayers: partySize, connectedPlayers: partySize, state: "Waiting" }],
    ["StatusUpdate", queuedPayload(ticket, partySize, 0)],
  ];
  for (const [name, payload] of steps) {
    if (!send(ws, name, payload)) return;
    await sleep(STEP_DELAY_MS);
  }

  const session = await waitForSession(ws, ticket);
  if (!session) return;
  const matchId = newId();
  if (!send(ws, "StatusUpdate", { matchId, state: "SessionAssignment" })) return;
  await sleep(STEP_DELAY_MS);
  if (!send(ws, "Play", { matchId, sessionId: session.sessionId, joinDelaySec: 1 })) return;
  logger.mm("Match assigned", `${ticket.accountId} -> ${session.server.host}:${session.server.port} (${ticket.bucket.playlist})`);
  await sleep(CLOSE_AFTER_PLAY_MS);
  if (isOpen(ws)) ws.close(NORMAL_CLOSURE);
}

export function startMatchmaker(port: number, withXmpp = false) {
  Bun.serve<SocketData>({
    port,
    fetch(request, server) {
      const headers = upgradeHeaders(request);
      const protocol = request.headers.get("sec-websocket-protocol") ?? "";

      if (withXmpp && protocol.toLowerCase().includes("xmpp")) {
        if (server.upgrade(request, { data: xmppSocketData(), headers })) return undefined;
        return new Response("Upgrade required", { status: 426 });
      }

      const ticketId = ticketIdFrom(request.headers.get("authorization"));
      const ticket = ticketId ? takeTicket(ticketId) : undefined;
      if (!ticket) return new Response("Invalid matchmaking ticket", { status: 401 });
      if (server.upgrade(request, { data: { kind: "mm", ticket, closed: false }, headers })) return undefined;
      return new Response("Upgrade required", { status: 426 });
    },
    websocket: {
      open(ws) {
        if (ws.data.kind === "xmpp") return xmppOpen(ws as unknown as XmppSocket);
        void queue(ws, ws.data.ticket).catch((error: unknown) => logger.error("Matchmaker queue failed", error instanceof Error ? error.message : String(error)));
      },
      message(ws, message) {
        if (ws.data.kind === "xmpp") xmppMessage(ws as unknown as XmppSocket, message);
      },
      close(ws) {
        if (ws.data.kind === "xmpp") return xmppClose(ws as unknown as XmppSocket);
        ws.data.closed = true;
      },
    },
  });
  logger.mm("Listening", `ws://localhost:${port}${withXmpp ? " (with XMPP)" : ""}`);
}
