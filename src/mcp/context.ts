import type { BuildInfo } from "../core/build";
import { nowIso } from "../core/ids";
import { openProfile } from "../profiles/repository";
import type { ProfileSession, ProfileUpdate } from "../profiles/session";
import { profileJson } from "../storage/documents";

export interface McpNotification {
  type: string;
  primary: boolean;
  [key: string]: unknown;
}

export interface McpResponse extends ProfileUpdate {
  serverTime: string;
  multiUpdate: ProfileUpdate[];
  notifications: McpNotification[];
  responseVersion: number;
}

export class CommandContext {
  readonly notifications: McpNotification[] = [];
  private readonly sessions = new Map<string, ProfileSession>();
  readonly profile: ProfileSession;

  constructor(
    readonly accountId: string,
    readonly profileId: string,
    readonly build: BuildInfo,
    readonly body: Record<string, unknown>,
  ) {
    this.profile = this.open(profileId);
  }

  open(profileId: string, accountId = this.accountId): ProfileSession {
    const key = `${accountId}:${profileId}`;
    const existing = this.sessions.get(key);
    if (existing) return existing;
    const session = openProfile(accountId, profileId, this.build);
    this.sessions.set(key, session);
    return session;
  }

  string(name: string, fallback = ""): string {
    const value = this.body[name];
    return typeof value === "string" ? value : fallback;
  }

  number(name: string, fallback = 0): number {
    const value = this.body[name];
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  }

  boolean(name: string, fallback = false): boolean {
    const value = this.body[name];
    return typeof value === "boolean" ? value : fallback;
  }

  strings(name: string): string[] {
    const value = this.body[name];
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
  }

  respond(clientRevision: number): McpResponse {
    for (const session of this.sessions.values()) session.commit();
    const multiUpdate = [...this.sessions.values()]
      .filter((session) => session !== this.profile && session.accountId === this.accountId && session.dirty)
      .map((session) => session.update(session.baseRevision));
    return {
      ...this.profile.update(clientRevision),
      serverTime: nowIso(),
      multiUpdate,
      notifications: this.notifications,
      responseVersion: 1,
    };
  }
}

function updateJson(update: ProfileUpdate): string {
  const changes = update.profileChanges.map((change) =>
    change.changeType === "fullProfileUpdate"
      ? `{"changeType":"fullProfileUpdate","profile":${profileJson(change.profile)}}`
      : JSON.stringify(change),
  );
  const { profileChanges: _changes, ...rest } = update;
  const head = JSON.stringify(rest);
  return `${head.slice(0, -1)},"profileChanges":[${changes.join(",")}]}`;
}

export function responseJson(response: McpResponse): string {
  const { multiUpdate, notifications, serverTime, responseVersion, ...update } = response;
  const extras = JSON.stringify({ serverTime, notifications, responseVersion });
  const body = updateJson(update);
  return `${body.slice(0, -1)},"multiUpdate":[${multiUpdate.map(updateJson).join(",")}],${extras.slice(1)}`;
}

export type Command = (context: CommandContext) => void;
