import type { Connection } from "./connection";
import { formatJid, type Jid } from "./jid";
import { NS } from "./namespaces";
import { serialize, xml, type XmlElement, type XmlNode } from "./xml";

interface Occupant {
  nick: string;
  connection: Connection;
  presence: XmlNode;
  owner: boolean;
}

interface Room {
  key: string;
  jid: string;
  occupants: Map<string, Occupant>;
}

export type RoomLeaveListener = (connection: Connection, roomName: string) => void;

export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private readonly leaveListeners = new Set<RoomLeaveListener>();

  constructor(private readonly isPublic: (name: string) => boolean) {}

  onLeave(listener: RoomLeaveListener): () => void {
    this.leaveListeners.add(listener);
    return () => this.leaveListeners.delete(listener);
  }

  occupantCount(name: string): number {
    let count = 0;
    for (const room of this.rooms.values()) {
      if (room.key.startsWith(`${name.toLowerCase()}@`)) count += room.occupants.size;
    }
    return count;
  }

  isIn(connection: Connection, name: string): boolean {
    const prefix = `${name.toLowerCase()}@`;
    for (const key of connection.rooms) if (key.startsWith(prefix)) return true;
    return false;
  }

  presence(connection: Connection, stanza: XmlNode, target: Jid) {
    const room = this.rooms.get(roomKey(target));
    const current = room ? occupantOf(room, connection) : undefined;
    if (stanza.attributes.type === "unavailable") {
      if (room && current) this.leave(room, current);
      return;
    }
    if (stanza.attributes.type) return;
    if (!target.resource) return this.reject(connection, stanza, "modify", "jid-malformed");
    if (current && current.nick === target.resource) {
      current.presence = stanza;
      this.broadcastPresence(room!, current);
      return;
    }
    if (room && current) this.leave(room, current);
    this.join(connection, stanza, target);
  }

  message(connection: Connection, stanza: XmlNode, target: Jid) {
    const room = this.rooms.get(roomKey(target));
    const sender = room ? occupantOf(room, connection) : undefined;
    if (!room || !sender) return this.reject(connection, stanza, "cancel", "not-acceptable");
    const from = `${room.jid}/${sender.nick}`;
    if (target.resource) {
      const recipient = room.occupants.get(target.resource);
      if (!recipient) return this.reject(connection, stanza, "cancel", "item-not-found");
      recipient.connection.send(serialize(stanza, { from, to: recipient.connection.jid }));
      return;
    }
    if (stanza.attributes.type !== "groupchat") return;
    for (const occupant of room.occupants.values()) {
      occupant.connection.send(serialize(stanza, { from, to: occupant.connection.jid }));
    }
  }

  iq(connection: Connection, stanza: XmlNode, target: Jid) {
    if (stanza.attributes.type !== "get" && stanza.attributes.type !== "set") return;
    connection.send(xml({ name: "iq", attrs: { type: "result", id: stanza.attributes.id, from: formatJid(target), to: connection.jid } }));
  }

  leaveAll(connection: Connection) {
    for (const key of [...connection.rooms]) {
      const room = this.rooms.get(key);
      const occupant = room ? occupantOf(room, connection) : undefined;
      if (room && occupant) this.leave(room, occupant);
    }
  }

  private join(connection: Connection, stanza: XmlNode, target: Jid) {
    const key = roomKey(target);
    let room = this.rooms.get(key);
    const created = !room;
    if (!room) {
      room = { key, jid: `${target.local}@${target.domain}`, occupants: new Map() };
      this.rooms.set(key, room);
    }
    if (room.occupants.has(target.resource)) {
      if (created) this.rooms.delete(key);
      return this.reject(connection, stanza, "cancel", "conflict");
    }
    const occupant: Occupant = { nick: target.resource, connection, presence: stanza, owner: created && !this.isPublic(target.local) };
    for (const other of room.occupants.values()) connection.send(occupantPresence(room, other, connection.jid!, []));
    room.occupants.set(occupant.nick, occupant);
    connection.rooms.add(key);
    for (const other of room.occupants.values()) {
      const codes = other === occupant ? (occupant.owner ? ["110", "201"] : ["110"]) : [];
      other.connection.send(occupantPresence(room, occupant, other.connection.jid!, codes));
    }
  }

  private leave(room: Room, occupant: Occupant) {
    for (const other of room.occupants.values()) {
      other.connection.send(occupantPresence(room, occupant, other.connection.jid!, other === occupant ? ["110"] : [], "unavailable"));
    }
    room.occupants.delete(occupant.nick);
    occupant.connection.rooms.delete(room.key);
    if (room.occupants.size === 0) this.rooms.delete(room.key);
    const name = room.jid.slice(0, room.jid.indexOf("@"));
    for (const listener of this.leaveListeners) listener(occupant.connection, name);
  }

  private broadcastPresence(room: Room, occupant: Occupant) {
    for (const other of room.occupants.values()) {
      other.connection.send(occupantPresence(room, occupant, other.connection.jid!, other === occupant ? ["110"] : []));
    }
  }

  private reject(connection: Connection, stanza: XmlNode, type: string, condition: string) {
    connection.send(errorStanza(stanza, connection.jid ?? "", type, condition));
  }
}

function roomKey(target: Jid): string {
  return `${target.local}@${target.domain}`.toLowerCase();
}

function occupantOf(room: Room, connection: Connection): Occupant | undefined {
  for (const occupant of room.occupants.values()) if (occupant.connection === connection) return occupant;
  return undefined;
}

function occupantPresence(room: Room, occupant: Occupant, to: string, codes: string[], type?: string): string {
  const own: XmlElement[] = type === "unavailable"
    ? []
    : occupant.presence.children
        .filter((child) => child.name !== "x" || !String(child.attributes.xmlns ?? "").startsWith(NS.muc))
        .map(toElement);
  return xml({
    name: "presence",
    attrs: { from: `${room.jid}/${occupant.nick}`, to, type, xmlns: NS.client },
    children: [
      ...own,
      {
        name: "x",
        attrs: { xmlns: NS.mucUser },
        children: [
          { name: "item", attrs: { affiliation: occupant.owner ? "owner" : "none", role: type === "unavailable" ? "none" : occupant.owner ? "moderator" : "participant", jid: occupant.connection.jid } },
          ...codes.map((code) => ({ name: "status", attrs: { code } })),
        ],
      },
    ],
  });
}

function toElement(node: XmlNode): XmlElement {
  return { name: node.name, attrs: node.attributes, text: node.content || undefined, children: node.children.map(toElement) };
}

export function errorStanza(stanza: XmlNode, to: string, type: string, condition: string): string {
  return xml({
    name: stanza.name,
    attrs: { type: "error", id: stanza.attributes.id, from: stanza.attributes.to, to, xmlns: NS.client },
    children: [{ name: "error", attrs: { type }, children: [{ name: condition, attrs: { xmlns: NS.stanzas } }] }],
  });
}
