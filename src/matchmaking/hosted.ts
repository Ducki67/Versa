import { newId, nowIso } from "../core/ids";

const STALE_AFTER_MS = 75_000;
const UNUSABLE_ADDRESSES = new Set(["", "0.0.0.0", "::"]);

const SETTINGS = {
  maxPublicPlayers: 100,
  maxPrivatePlayers: 0,
  allowJoinInProgress: false,
  shouldAdvertise: true,
  isDedicated: true,
  usesStats: false,
  allowInvites: false,
  usesPresence: false,
  allowJoinViaPresence: true,
  allowJoinViaPresenceFriendsOnly: false,
  buildUniqueId: "0",
};

const EDITABLE = ["ownerId", "ownerName", "serverName", "serverAddress", "serverPort", "attributes", ...Object.keys(SETTINGS)];

export interface HostedSession {
  id: string;
  ownerId: string;
  ownerName: string;
  serverName: string;
  serverAddress: string;
  serverPort: number;
  maxPublicPlayers: number;
  maxPrivatePlayers: number;
  openPublicPlayers: number;
  openPrivatePlayers: number;
  attributes: Record<string, unknown>;
  publicPlayers: string[];
  privatePlayers: string[];
  allowJoinInProgress: boolean;
  shouldAdvertise: boolean;
  isDedicated: boolean;
  usesStats: boolean;
  allowInvites: boolean;
  usesPresence: boolean;
  allowJoinViaPresence: boolean;
  allowJoinViaPresenceFriendsOnly: boolean;
  buildUniqueId: string;
  started: boolean;
  lastUpdated: string;
  hostAccountId: string;
}

export type HostedChange = "created" | "updated" | "removed";

export type HostedListener = (session: HostedSession, change: HostedChange) => void;

const sessions = new Map<string, HostedSession>();
const listeners = new Set<HostedListener>();

function emit(session: HostedSession, change: HostedChange) {
  for (const listener of listeners) listener(session, change);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function apply(session: HostedSession, body: unknown) {
  if (!isRecord(body)) return;
  const target = session as unknown as Record<string, unknown>;
  for (const field of EDITABLE) {
    const value = body[field];
    if (value === undefined) continue;
    if (field === "attributes") {
      if (isRecord(value)) session.attributes = { ...session.attributes, ...value };
    } else if (field === "serverAddress") {
      if (typeof value === "string" && !UNUSABLE_ADDRESSES.has(value)) session.serverAddress = value;
    } else if (typeof value === typeof target[field]) {
      target[field] = value;
    }
  }
}

function countOpenSlots(session: HostedSession) {
  session.openPublicPlayers = Math.max(0, session.maxPublicPlayers - session.publicPlayers.length);
  session.openPrivatePlayers = Math.max(0, session.maxPrivatePlayers - session.privatePlayers.length);
}

function touch(session: HostedSession) {
  session.lastUpdated = nowIso();
}

function prune(now = Date.now()) {
  for (const [id, session] of sessions) {
    if (now - Date.parse(session.lastUpdated) <= STALE_AFTER_MS) continue;
    sessions.delete(id);
    emit(session, "removed");
  }
}

export const hostedSessions = {
  onChange(listener: HostedListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  create(body: unknown, remoteAddress: string, hostAccountId: string): HostedSession {
    prune();
    const session: HostedSession = {
      id: newId(),
      ownerId: "",
      ownerName: "",
      serverName: "",
      serverAddress: "",
      serverPort: 0,
      ...SETTINGS,
      openPublicPlayers: 0,
      openPrivatePlayers: 0,
      attributes: {},
      publicPlayers: [],
      privatePlayers: [],
      started: false,
      lastUpdated: nowIso(),
      hostAccountId,
    };
    apply(session, body);
    if (UNUSABLE_ADDRESSES.has(session.serverAddress)) session.serverAddress = remoteAddress;
    countOpenSlots(session);
    for (const [id, previous] of sessions) {
      if (hostAccountId && previous.hostAccountId === hostAccountId && previous.serverPort === session.serverPort && previous.serverAddress === session.serverAddress) {
        sessions.delete(id);
        emit(previous, "removed");
      }
    }
    sessions.set(session.id, session);
    emit(session, "created");
    return session;
  },

  get(id: string): HostedSession | undefined {
    prune();
    return sessions.get(id);
  },

  list(): HostedSession[] {
    prune();
    return [...sessions.values()];
  },

  atEndpoint(host: string, port: number): HostedSession | undefined {
    prune();
    for (const session of sessions.values()) {
      if (session.serverPort === port && session.serverAddress.toLowerCase() === host.toLowerCase()) return session;
    }
    return undefined;
  },

  update(id: string, body: unknown): HostedSession | undefined {
    const session = this.get(id);
    if (!session) return undefined;
    apply(session, body);
    countOpenSlots(session);
    touch(session);
    emit(session, "updated");
    return session;
  },

  heartbeat(id: string): HostedSession | undefined {
    const session = this.get(id);
    if (!session) return undefined;
    touch(session);
    emit(session, "updated");
    return session;
  },

  setStarted(id: string, started: boolean): HostedSession | undefined {
    const session = this.get(id);
    if (!session) return undefined;
    session.started = started;
    touch(session);
    emit(session, "updated");
    return session;
  },

  addPlayers(id: string, body: unknown): HostedSession | undefined {
    const session = this.get(id);
    if (!session) return undefined;
    for (const list of ["publicPlayers", "privatePlayers"] as const) {
      const incoming = isRecord(body) && Array.isArray(body[list]) ? (body[list] as unknown[]).map(String) : [];
      for (const accountId of incoming) if (!session[list].includes(accountId)) session[list].push(accountId);
    }
    countOpenSlots(session);
    touch(session);
    return session;
  },

  removePlayers(id: string, body: unknown): HostedSession | undefined {
    const session = this.get(id);
    if (!session) return undefined;
    const leaving = new Set((Array.isArray(body) ? body : []).map(String));
    session.publicPlayers = session.publicPlayers.filter((accountId) => !leaving.has(accountId));
    session.privatePlayers = session.privatePlayers.filter((accountId) => !leaving.has(accountId));
    countOpenSlots(session);
    touch(session);
    return session;
  },

  remove(id: string): boolean {
    const session = sessions.get(id);
    if (!session) return false;
    sessions.delete(id);
    emit(session, "removed");
    return true;
  },
};

export function hostedSessionJson(session: HostedSession) {
  const { hostAccountId: _host, ...view } = session;
  return { ...view, totalPlayers: session.publicPlayers.length + session.privatePlayers.length };
}
