import { parseXml, type XmlNode } from "./xml";

const MAX_BUFFER = 1024 * 1024;

export interface StreamHandlers {
  onStreamStart(attributes: Record<string, string>): void;
  onStanza(stanza: XmlNode): void;
  onStreamEnd(): void;
}

function tagEnd(source: string, from: number): number {
  let quote = "";
  for (let index = from; index < source.length; index++) {
    const char = source[index];
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      return index;
    }
  }
  return -1;
}

function skipPast(source: string, from: number, marker: string): number {
  const end = source.indexOf(marker, from);
  return end === -1 ? -1 : end + marker.length;
}

function elementEnd(source: string, start: number): number {
  let depth = 0;
  let index = start;
  while (index < source.length) {
    const open = source.indexOf("<", index);
    if (open === -1) return -1;
    if (source.startsWith("<!--", open)) {
      index = skipPast(source, open, "-->");
    } else if (source.startsWith("<![CDATA[", open)) {
      index = skipPast(source, open, "]]>");
    } else if (source.startsWith("<?", open)) {
      index = skipPast(source, open, "?>");
    } else {
      const close = tagEnd(source, open + 1);
      if (close === -1) return -1;
      if (source[open + 1] === "/") depth -= 1;
      else if (source[close - 1] !== "/") depth += 1;
      index = close + 1;
      if (depth === 0) return index;
    }
    if (index === -1) return -1;
  }
  return -1;
}

export class XmppStreamParser {
  private buffer = "";
  private readonly decoder = new TextDecoder();

  constructor(private readonly handlers: StreamHandlers) {}

  write(chunk: Uint8Array) {
    this.buffer += this.decoder.decode(chunk, { stream: true });
    if (this.buffer.length > MAX_BUFFER) throw new Error("Stanza too large");
    this.drain();
  }

  private drain() {
    for (;;) {
      const start = this.buffer.search(/\S/);
      if (start === -1) {
        this.buffer = "";
        return;
      }
      if (start > 0) this.buffer = this.buffer.slice(start);
      if (!this.buffer.startsWith("<")) throw new Error("Text outside of a stanza");

      if (this.buffer.startsWith("<?")) {
        const end = skipPast(this.buffer, 0, "?>");
        if (end === -1) return;
        this.buffer = this.buffer.slice(end);
        continue;
      }

      if (this.buffer.startsWith("</stream:stream")) {
        const end = tagEnd(this.buffer, 1);
        if (end === -1) return;
        this.buffer = this.buffer.slice(end + 1);
        this.handlers.onStreamEnd();
        continue;
      }

      if (this.buffer.startsWith("<stream:stream")) {
        const end = tagEnd(this.buffer, 1);
        if (end === -1) return;
        const header = parseXml(`${this.buffer.slice(0, end).replace(/\/$/, "")}/>`);
        this.buffer = this.buffer.slice(end + 1);
        this.handlers.onStreamStart(header?.attributes ?? {});
        continue;
      }

      const end = elementEnd(this.buffer, 0);
      if (end === -1) return;
      const stanza = parseXml(this.buffer.slice(0, end));
      this.buffer = this.buffer.slice(end);
      if (!stanza) throw new Error("Malformed stanza");
      this.handlers.onStanza(stanza);
    }
  }
}
