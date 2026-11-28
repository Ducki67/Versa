import path from "path";

function text(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

function integer(name: string, fallback: number): number {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) ? value : fallback;
}

function flag(name: string, fallback: boolean): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  if (value === undefined || value === "") return fallback;
  return value === "true" || value === "1" || value === "yes";
}

const DYNAMIC_PORT = "{port}";

function hostAndPort(value: string, fallbackPort: number): { host: string; port: number | null } {
  const separator = value.lastIndexOf(":");
  const host = (separator === -1 ? value : value.slice(0, separator)).trim() || "127.0.0.1";
  const port = separator === -1 ? "" : value.slice(separator + 1).trim();
  if (port.toLowerCase() === DYNAMIC_PORT) return { host, port: null };
  return { host, port: Number.parseInt(port, 10) || fallbackPort };
}

export type XmppTransportSetting = "auto" | "tcp" | "ws";

function transport(value: string): XmppTransportSetting {
  const normalized = value.toLowerCase();
  return normalized === "tcp" || normalized === "ws" ? normalized : "auto";
}

function manifestFile(value: string): string {
  return value.toLowerCase().endsWith(".manifest") ? value : `${value}.manifest`;
}

export const DATA_DIR = path.resolve(text("DATA_DIR", path.resolve(import.meta.dir, "../data")));

const gameserver = hostAndPort(text("GAMESERVER_IP", "127.0.0.1:7777"), 7777);

export const config = {
  name: text("BACKEND_NAME", "Versa"),
  port: integer("PORT", 3551),
  xmppPort: integer("XMPP_PORT", 85),
  xmppTcpPort: integer("XMPP_TCP_PORT", 5222),
  xmppTransport: transport(text("XMPP_TRANSPORT", "auto")),
  matchmakerPort: integer("MATCHMAKER_PORT", 80),
  matchmakerUrl: text("MATCHMAKER_IP", "ws://127.0.0.1"),
  gameserverHost: gameserver.host,
  gameserverPort: gameserver.port,
  gameserverSecret: text("GAMESERVER_SECRET", ""),
  killOccupiedPorts: flag("KILL_OCCUPIED_PORTS", true),
  fullLocker: flag("FULL_LOCKER", true),
  startingVbucks: integer("STARTING_VBUCKS", 10000),
  manifests: {
    ios: manifestFile(text("IOS_MANIFEST_ID", "default.manifest")),
    android: manifestFile(text("ANDROID_MANIFEST_ID", "default.manifest")),
  },
};

export function matchmakerServiceUrl(): string {
  return /:\d+$/.test(config.matchmakerUrl) ? config.matchmakerUrl : `${config.matchmakerUrl}:${config.matchmakerPort}`;
}
