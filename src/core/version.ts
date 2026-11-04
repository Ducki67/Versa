export interface FortniteVersion {
  season: number;
  build: number;
  CL: string;
  lobby: string;
}

const CL_TO_BUILD: Record<number, number> = {
  3700114: 1.72,
  3724489: 1.8,
  3729133: 1.81,
  3741772: 1.82,
  3757339: 1.9,
  3775276: 1.91,
  3790078: 1.1,
};

function chapterForSeason(season: number): number {
  if (season <= 10) return 1;
  if (season <= 18) return 2;
  if (season <= 22) return 3;
  if (season <= 27) return 4;
  if (season <= 31) return 5;
  return 6;
}

export function resolveVersion(userAgent: string | null | undefined): FortniteVersion {
  const raw = userAgent ?? "";
  let cl = 0;
  let build = 0;

  const clMatch = raw.match(/-CL-(\d+)/i) ?? raw.match(/-(\d{6,})/);
  if (clMatch) cl = Number(clMatch[1]);

  const threePart = raw.match(/Release-(\d+)\.(\d+)\.(\d+)/i);
  const twoPart = raw.match(/Release-(\d+\.\d+)/i);
  if (threePart) build = Number(`${threePart[1]}.${threePart[2]}${threePart[3]}`);
  else if (twoPart) build = Number(twoPart[1]);

  if (!build && cl && CL_TO_BUILD[cl] !== undefined) build = CL_TO_BUILD[cl];
  if (!build) build = 1.0;

  const season = Math.max(1, Math.floor(build));
  const chapter = chapterForSeason(season);

  return { cl, build, season, chapter, lobby: `LobbySeason${season}` };
}