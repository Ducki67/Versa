import { newId } from "../core/ids";
import { NS, XMPP_DOMAIN } from "./namespaces";
import { xml, type XmlElement, type XmlNode } from "./xml";

export type TransportKind = "tcp" | "ws";

export interface Transport {
  kind: TransportKind;
  remoteAddress: string;
  write(text: string): void;
  end(): void;
}

export class Connection {
  readonly id = newId();
  readonly streamId = newId();
  readonly rooms = new Set<string>();
  domain = XMPP_DOMAIN;
  accountId: string | undefined;
  displayName: string | undefined;
  resource: string | undefined;
  jid: string | undefined;
  available = false;
  presence: XmlNode | undefined;
  closed = false;

  constructor(readonly transport: Transport) {}

  get kind(): TransportKind {
    return this.transport.kind;
  }

  get bare(): string | undefined {
    return this.accountId ? `${this.accountId}@${this.domain}` : undefined;
  }

  get mucDomain(): string {
    return `muc.${this.domain}`;
  }

  send(text: string) {
    if (!this.closed) this.transport.write(text);
  }

  openStream() {
    if (this.kind === "ws") {
      this.send(xml({ name: "open", attrs: { xmlns: NS.framing, from: this.domain, id: this.streamId, version: "1.0", "xml:lang": "en" } }));
    } else {
      this.send(`<?xml version='1.0'?><stream:stream xmlns="${NS.client}" xmlns:stream="${NS.streams}" from="${this.domain}" id="${this.streamId}" version="1.0" xml:lang="en">`);
    }
  }

  sendFeatures(children: XmlElement[]) {
    this.send(xml({ name: "stream:features", attrs: this.kind === "ws" ? { "xmlns:stream": NS.streams } : {}, children }));
  }

  close(condition?: string) {
    if (this.closed) return;
    if (condition) {
      this.send(xml({ name: "stream:error", attrs: this.kind === "ws" ? { "xmlns:stream": NS.streams } : {}, children: [{ name: condition, attrs: { xmlns: NS.streamErrors } }] }));
    }
    this.send(this.kind === "ws" ? xml({ name: "close", attrs: { xmlns: NS.framing } }) : "</stream:stream>");
    this.closed = true;
    this.transport.end();
  }
}
