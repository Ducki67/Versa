import crypto from "crypto";

export function getVersionInfo(userAgent: string): {
  season: number;
  build: number;
  CL: string;
} {
  const match = userAgent.match(
    /Fortnite\/\+\+Fortnite\+Release-(\d+)\.(\d+)-CL-(\d+)/
  );
  if (!match) return { season: 1, build: 1.0, CL: "0" };
  return {
    season: Math.max(1, parseInt(match[1])),
    build: Math.max(1.0, parseFloat(`${match[1]}.${match[2]}`)),
    CL: match[3],
  };
}

export function resolveVersion(userAgent: string | null | undefined): {
  season: number;
  build: number;
  CL: string;
  lobby: string;
} {
  const raw = userAgent ?? "";
  let cl = 0;
  let build = 0;

  const clMatch = raw.match(/-CL-(\d+)/i) ?? raw.match(/-(\d{6,})/);
  if (clMatch) cl = Number(clMatch[1]);

  const threePart = raw.match(/Release-(\d+)\.(\d+)\.(\d+)/i);
  const twoPart = raw.match(/Release-(\d+\.\d+)/i);
  if (threePart) build = Number(`${threePart[1]}.${threePart[2]}${threePart[3]}`);
  else if (twoPart) build = Number(twoPart[1]);

  if (!build && cl && cl !== undefined) build = 1.0; // simplified - no CL_TO_BUILD map
  if (!build) build = 1.0;

  const season = Math.max(1, Math.floor(build));
  const lobby = `LobbySeason${season}`;

  return { season, build, CL: String(cl), lobby };
}

export function makeID(): string {
  return crypto.randomUUID();
}

export function generateTokenHash(): string {
  return crypto.randomBytes(20).toString("hex");
}

export function sha1(content: string | Buffer): string {
  return crypto.createHash("sha1").update(content).digest("hex");
}

export function sha256(content: string | Buffer): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

export function generateExchangeCode(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function timeAsISO(): string {
  return new Date().toISOString();
}
