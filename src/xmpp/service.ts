import { newGuid, nowIso } from "../core/ids";
import { authenticateAccessToken } from "../middleware/auth";
import { social } from "../services/social";
import { logger } from "../utils/logger";
import { Connection } from "./connection";
import { formatJid, parseJid, type Jid } from "./jid";
import { NS } from "./namespaces";
import { errorStanza, Rooms } from "./rooms";
import { childContent, findChild, serialize, xml, type XmlNode } from "./xml";

export const GENERAL_CHAT_ROOMS = { global: "Global", athena: "GlobalBattleRoyale", founders: "Founders" } as const;

const PUBLIC_ROOMS = new Set(Object.values(GENERAL_CHAT_ROOMS).map((name) => name.toLowerCase()));

type OnlineListener = (accountId: string, online: boolean) => void;

class XmppService {
  private readonly online = new Map<string, Map<string, Connection>>();
  private readonly connections = new Set<Connection>();
  private readonly onlineListeners = new Set<OnlineListener>();
  private readonly roomLeaves = new Map<string, Map<string, number>>();
  readonly rooms = new Rooms((name) => PUBLIC_ROOMS.has(name.toLowerCase()));

  constructor() {
    this.rooms.onLeave((connection, roomName) => {
      if (!connection.accountId || !PUBLIC_ROOMS.has(roomName.toLowerCase())) return;
      let leaves = this.roomLeaves.get(connection.accountId);
      if (!leaves) this.roomLeaves.set(connection.accountId, (leaves = new Map()));
      leaves.set(roomName.toLowerCase(), Date.now());
    });
    social.onChange((accountId, otherAccountId, result) => {
      if (result.ok && (result.action === "accepted" || result.action === "removed" || result.action === "blocked")) {
        this.contactsChanged(accountId, otherAccountId, result.action === "accepted");
      }
    });
  }

  accept(connection: Connection) {
    this.connections.add(connection);
  }

  streamStarted(connection: Connection, attributes: Record<string, string>) {
    if (attributes.to) connection.domain = attributes.to.toLowerCase();
    connection.openStream();
    if (connection.accountId) {
      connection.sendFeatures([
        { name: "bind", attrs: { xmlns: NS.bind } },
        { name: "session", attrs: { xmlns: NS.session } },
      ]);
    } else {
      connection.sendFeatures([{ name: "mechanisms", attrs: { xmlns: NS.sasl }, children: [{ name: "mechanism", text: "PLAIN" }] }]);
    }
  }

  receive(connection: Connection, stanza: XmlNode) {
    if (connection.closed) return;
    if (stanza.name === "open") return this.streamStarted(connection, stanza.attributes);
    if (stanza.name === "close") return connection.close();
    if (!connection.accountId) return this.authenticate(connection, stanza);
    if (!connection.jid) return this.bind(connection, stanza);
    switch (stanza.name) {
      case "iq":
        return this.onIq(connection, stanza);
      case "presence":
        return this.onPresence(connection, stanza);
      case "message":
        return this.onMessage(connection, stanza);
    }
  }

  disconnected(connection: Connection) {
    connection.closed = true;
    if (!this.connections.delete(connection)) return;
    if (!connection.accountId || !connection.jid || !connection.resource) return;
    if (connection.available) {
      connection.available = false;
      this.broadcastPresence(connection, xml({ name: "presence", attrs: { type: "unavailable" } }));
    }
    this.rooms.leaveAll(connection);
    const resources = this.online.get(connection.accountId);
    if (resources?.get(connection.resource) === connection) {
      resources.delete(connection.resource);
      if (resources.size === 0) {
        this.online.delete(connection.accountId);
        this.roomLeaves.delete(connection.accountId);
        this.emitOnline(connection.accountId, false);
      }
    }
    logger.xmpp("Disconnected", `${connection.displayName ?? connection.accountId} (${this.online.size} online)`);
  }

  isOnline(accountId: string): boolean {
    return this.online.has(accountId);
  }

  onlineAccounts(): string[] {
    return [...this.online.keys()];
  }

  onOnlineChange(listener: OnlineListener): () => void {
    this.onlineListeners.add(listener);
    return () => this.onlineListeners.delete(listener);
  }

  roomOccupants(name: string): number {
    return this.rooms.occupantCount(name);
  }

  async waitForRoomsLeft(accountId: string, names: string[], timeoutMs: number): Promise<void> {
    const inside = () => this.resourcesOf(accountId).some((connection) => names.some((name) => this.rooms.isIn(connection, name)));
    if (!inside()) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(done, timeoutMs);
      const stop = this.rooms.onLeave(() => {
        if (!inside()) done();
      });
      function done() {
        clearTimeout(timer);
        stop();
        resolve();
      }
    });
  }

  lastRoomLeave(accountId: string, names: string[]): number {
    const leaves = this.roomLeaves.get(accountId);
    return Math.max(-Infinity, ...names.map((name) => leaves?.get(name.toLowerCase()) ?? -Infinity));
  }

  sendToAccount(accountId: string, body: unknown): boolean {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    const targets = this.boundResources(accountId);
    for (const connection of targets) {
      connection.send(xml({ name: "message", attrs: { from: `xmpp-admin@${connection.domain}`, to: connection.jid, xmlns: NS.client }, children: [{ name: "body", text }] }));
    }
    return targets.length > 0;
  }

  notify(accountId: string, type: string, payload: unknown): boolean {
    return this.sendToAccount(accountId, { type, payload, timestamp: nowIso() });
  }

  kick(accountId: string) {
    for (const connection of this.resourcesOf(accountId)) connection.close("policy-violation");
  }

  closeAll() {
    for (const connection of this.connections) connection.close("system-shutdown");
  }

  private emitOnline(accountId: string, online: boolean) {
    for (const listener of this.onlineListeners) listener(accountId, online);
  }

  private resourcesOf(accountId: string): Connection[] {
    return [...(this.online.get(accountId)?.values() ?? [])];
  }

  private boundResources(accountId: string): Connection[] {
    return this.resourcesOf(accountId).filter((connection) => connection.jid && !connection.closed);
  }

  private audience(connection: Connection): Connection[] {
    const contacts = social.friendIds(connection.accountId!).flatMap((id) => this.resourcesOf(id));
    const ownOthers = this.resourcesOf(connection.accountId!).filter((other) => other !== connection);
    return [...contacts, ...ownOthers].filter((other) => other.available && !other.closed);
  }

  private broadcastPresence(connection: Connection, presence: string | XmlNode) {
    for (const other of this.audience(connection)) other.send(retarget(presence, connection.jid!, other.jid!));
  }

  private contactsChanged(a: string, b: string, linked: boolean) {
    for (const [from, to] of [[a, b], [b, a]] as const) {
      for (const sender of this.boundResources(from).filter((connection) => connection.available && connection.presence)) {
        for (const recipient of this.boundResources(to).filter((connection) => connection.available)) {
          const presence = linked ? sender.presence! : xml({ name: "presence", attrs: { type: "unavailable" } });
          recipient.send(retarget(presence, sender.jid!, recipient.jid!));
        }
      }
    }
  }

  private authenticate(connection: Connection, stanza: XmlNode) {
    if (stanza.name !== "auth" || stanza.attributes.xmlns !== NS.sasl) return connection.close("not-authorized");
    if (stanza.attributes.mechanism && stanza.attributes.mechanism !== "PLAIN") {
      connection.send(xml({ name: "failure", attrs: { xmlns: NS.sasl }, children: [{ name: "invalid-mechanism" }] }));
      return;
    }
    const [authzid = "", authcid = "", password = ""] = Buffer.from(stanza.content, "base64").toString("utf8").split("\0");
    const accountId = (authcid || authzid).split("@")[0] ?? "";
    const token = password.startsWith("eg1~") ? password.slice(4) : password;
    const session = token ? authenticateAccessToken(token) : null;
    if (!session || !accountId || session.record.accountId !== accountId || !session.account) {
      logger.warn("XMPP login refused", accountId || "no account");
      connection.send(xml({ name: "failure", attrs: { xmlns: NS.sasl }, children: [{ name: "not-authorized" }] }));
      connection.close();
      return;
    }
    connection.accountId = accountId;
    connection.displayName = session.account.displayName;
    connection.send(xml({ name: "success", attrs: { xmlns: NS.sasl } }));
  }

  private bind(connection: Connection, stanza: XmlNode) {
    const request = findChild(stanza, "bind");
    if (stanza.name !== "iq" || stanza.attributes.type !== "set" || !request) {
      if (stanza.name === "iq") connection.send(errorStanza(stanza, "", "auth", "not-authorized"));
      return;
    }
    const accountId = connection.accountId!;
    const resource = childContent(request, "resource")?.trim() || newGuid();
    let resources = this.online.get(accountId);
    const first = !resources;
    if (!resources) this.online.set(accountId, (resources = new Map()));
    resources.get(resource)?.close("conflict");
    resources.set(resource, connection);
    connection.resource = resource;
    connection.jid = `${connection.bare}/${resource}`;
    connection.send(xml({
      name: "iq",
      attrs: { type: "result", id: stanza.attributes.id, to: connection.jid, xmlns: NS.client },
      children: [{ name: "bind", attrs: { xmlns: NS.bind }, children: [{ name: "jid", text: connection.jid }] }],
    }));
    logger.xmpp("Connected", `${connection.displayName} over ${connection.kind.toUpperCase()} (${this.online.size} online)`);
    if (first) this.emitOnline(accountId, true);
  }

  private reply(connection: Connection, stanza: XmlNode, children: XmlNode[] | string = "") {
    const inner = typeof children === "string" ? children : children.map((child) => serialize(child)).join("");
    const attrs = ` type="result"${stanza.attributes.id ? ` id="${escapeAttr(stanza.attributes.id)}"` : ""} from="${escapeAttr(stanza.attributes.to ?? connection.domain)}" to="${escapeAttr(connection.jid ?? "")}" xmlns="${NS.client}"`;
    connection.send(inner ? `<iq${attrs}>${inner}</iq>` : `<iq${attrs}/>`);
  }

  private serverIq(connection: Connection, stanza: XmlNode) {
    const query = stanza.children[0];
    const namespace = query?.attributes.xmlns;
    if (namespace === NS.roster && stanza.attributes.type === "get") {
      const items = social.friendIds(connection.accountId!)
        .map((id) => xml({ name: "item", attrs: { jid: `${id}@${connection.domain}`, subscription: "both" } }))
        .join("");
      return this.reply(connection, stanza, `<query xmlns="${NS.roster}">${items}</query>`);
    }
    if (namespace === NS.discoInfo && stanza.attributes.type === "get") {
      const features = [NS.ping, NS.discoInfo, NS.vcard, NS.muc].map((feature) => xml({ name: "feature", attrs: { var: feature } })).join("");
      return this.reply(connection, stanza, `<query xmlns="${NS.discoInfo}"><identity category="server" type="im" name="Versa"/>${features}</query>`);
    }
    if (namespace === NS.vcard && stanza.attributes.type === "get") {
      return this.reply(connection, stanza, `<vCard xmlns="${NS.vcard}"/>`);
    }
    this.reply(connection, stanza);
  }

  private onIq(connection: Connection, stanza: XmlNode) {
    const { type, to } = stanza.attributes;
    const target = to ? parseJid(to) : undefined;
    const routed = target && target.local && target.domain === connection.domain && to !== connection.bare;
    if (type === "result" || type === "error") {
      if (routed) this.deliver(target, stanza, connection.jid!);
      return;
    }
    if (type !== "get" && type !== "set") return connection.send(errorStanza(stanza, connection.jid!, "modify", "bad-request"));
    if (!target || to === connection.bare || (!target.local && target.domain === connection.domain)) return this.serverIq(connection, stanza);
    if (target.domain === connection.mucDomain) return this.rooms.iq(connection, stanza, target);
    if (routed && target.resource && this.deliver(target, stanza, connection.jid!)) return;
    connection.send(errorStanza(stanza, connection.jid!, "cancel", "service-unavailable"));
  }

  private onPresence(connection: Connection, stanza: XmlNode) {
    const { to, type } = stanza.attributes;
    if (to) {
      const target = parseJid(to);
      if (target.domain === connection.mucDomain && target.local) return this.rooms.presence(connection, stanza, target);
      if ((!type || type === "unavailable") && target.local && target.domain === connection.domain) this.deliver(target, stanza, connection.jid!);
      return;
    }
    if (type === "unavailable") {
      connection.available = false;
      this.broadcastPresence(connection, stanza);
      return;
    }
    if (type) return;
    const first = !connection.available;
    connection.available = true;
    connection.presence = stanza;
    this.broadcastPresence(connection, stanza);
    if (first) {
      for (const other of this.audience(connection)) {
        if (other.presence) connection.send(retarget(other.presence, other.jid!, connection.jid!));
      }
    }
  }

  private onMessage(connection: Connection, stanza: XmlNode) {
    const { to, type } = stanza.attributes;
    if (!to || type === "error") return;
    const target = parseJid(to);
    if (target.domain === connection.mucDomain && target.local) return this.rooms.message(connection, stanza, target);
    if (!target.local || target.domain !== connection.domain) return;
    if (type === "chat" && !social.friendIds(connection.accountId!).includes(target.local) && target.local !== connection.accountId) return;
    this.deliver(target, stanza, connection.jid!);
  }

  private deliver(target: Jid, stanza: XmlNode, from: string): boolean {
    const resources = this.online.get(target.local);
    const recipients = target.resource ? [resources?.get(target.resource)].filter((value): value is Connection => value !== undefined) : [...(resources?.values() ?? [])];
    for (const recipient of recipients) recipient.send(serialize(stanza, { from, to: stanza.attributes.to ?? formatJid(target) }));
    return recipients.length > 0;
  }
}

function escapeAttr(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]!);
}

function retarget(presence: string | XmlNode, from: string, to: string): string {
  if (typeof presence !== "string") return serialize(presence, { from, to, xmlns: NS.client });
  return presence.replace(/^<presence/, `<presence from="${escapeAttr(from)}" to="${escapeAttr(to)}" xmlns="${NS.client}"`);
}

export const xmpp = new XmppService();

export function sendToAccount(accountId: string, body: unknown): boolean {
  return xmpp.sendToAccount(accountId, body);
}
