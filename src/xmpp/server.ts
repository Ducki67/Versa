import type { ServerWebSocket, Socket } from "bun";
import { newId } from "../core/ids";
import { logger } from "../utils/logger";
import { Connection } from "./connection";
import { xmpp } from "./service";
import { XmppStreamParser } from "./stream";
import { parseXml } from "./xml";

export { sendToAccount, xmpp } from "./service";

export interface XmppSocketData {
  kind: "xmpp";
  connectionId: string;
  connection?: Connection;
}

export type XmppSocket = ServerWebSocket<XmppSocketData>;

const IDLE_TIMEOUT_SEC = 120;
const TCP_IDLE_TIMEOUT_SEC = 600;

export function xmppSocketData(): XmppSocketData {
  return { kind: "xmpp", connectionId: newId() };
}

export function xmppOpen(ws: XmppSocket) {
  const connection = new Connection({
    kind: "ws",
    remoteAddress: ws.remoteAddress,
    write: (text) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(text);
    },
    end: () => ws.close(1000),
  });
  ws.data.connection = connection;
  xmpp.accept(connection);
}

export function xmppMessage(ws: XmppSocket, raw: string | Buffer) {
  const connection = ws.data.connection;
  if (!connection) return;
  const text = typeof raw === "string" ? raw : raw.toString("utf8");
  const stanza = parseXml(text);
  if (!stanza) return connection.close("not-well-formed");
  try {
    xmpp.receive(connection, stanza);
  } catch (error) {
    logger.error("XMPP stanza failed", error instanceof Error ? error.message : String(error));
  }
}

export function xmppClose(ws: XmppSocket) {
  const connection = ws.data.connection;
  if (connection) xmpp.disconnected(connection);
}

export function upgradeHeaders(request: Request): Record<string, string> | undefined {
  const protocol = request.headers.get("sec-websocket-protocol");
  return protocol ? { "Sec-WebSocket-Protocol": protocol.split(",")[0]!.trim() } : undefined;
}

export function startXmppWebsocket(port: number) {
  Bun.serve<XmppSocketData>({
    port,
    fetch(request, server) {
      if (server.upgrade(request, { data: xmppSocketData(), headers: upgradeHeaders(request) })) return undefined;
      return new Response("XMPP needs a websocket upgrade", { status: 426 });
    },
    websocket: {
      idleTimeout: IDLE_TIMEOUT_SEC,
      open: xmppOpen,
      message: xmppMessage,
      close: xmppClose,
    },
  });
  logger.xmpp("Listening", `ws://localhost:${port}`);
}

interface TcpData {
  connection: Connection;
  parser: XmppStreamParser;
}

export function startXmppTcp(port: number) {
  Bun.listen<TcpData>({
    hostname: "0.0.0.0",
    port,
    socket: {
      open(socket: Socket<TcpData>) {
        socket.setNoDelay?.(true);
        const connection = new Connection({
          kind: "tcp",
          remoteAddress: socket.remoteAddress,
          write: (text) => {
            socket.write(text);
          },
          end: () => socket.end(),
        });
        const parser = new XmppStreamParser({
          onStreamStart: (attributes) => xmpp.streamStarted(connection, attributes),
          onStanza: (stanza) => xmpp.receive(connection, stanza),
          onStreamEnd: () => connection.close(),
        });
        socket.data = { connection, parser };
        socket.timeout(TCP_IDLE_TIMEOUT_SEC);
        logger.xmpp("TCP connection", socket.remoteAddress);
        xmpp.accept(connection);
      },
      data(socket, chunk) {
        try {
          socket.data.parser.write(chunk);
        } catch (error) {
          logger.warn("XMPP stream closed", error instanceof Error ? error.message : String(error));
          socket.data.connection.close("not-well-formed");
        }
      },
      timeout(socket) {
        socket.data.connection.close("connection-timeout");
      },
      close(socket) {
        xmpp.disconnected(socket.data.connection);
      },
      error(socket) {
        xmpp.disconnected(socket.data.connection);
      },
    },
  });
  logger.xmpp("Listening", `tcp://localhost:${port}`);
}
