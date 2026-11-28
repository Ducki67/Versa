export type Platform = "Windows" | "Mac" | "Linux" | "Android" | "IOS" | "Switch" | "PlayStation" | "Xbox";

export interface BuildInfo {
  major: number;
  minor: number;
  patch: number;
  version: string;
  season: number;
  chapter: number;
  changelist: number;
  platform: Platform;
  known: boolean;
}

const CHANGELIST_VERSIONS: Record<number, [number, number, number]> = {
  3532353: [1, 1, 0],
  3541083: [1, 2, 0],
  3700114: [1, 7, 2],
  3724489: [1, 8, 0],
  3729133: [1, 8, 1],
  3741772: [1, 8, 2],
  3757339: [1, 9, 0],
  3775276: [1, 9, 1],
  3790078: [1, 10, 0],
  3807424: [1, 11, 0],
  /*
  TODO: Add more changelist versions as needed from 1.11 to 38.11
  */
};

const PLATFORM_PATTERNS: Array<[RegExp, Platform]> = [
  [/\bAndroid\//i, "Android"],
  [/\bIOS\//i, "IOS"],
  [/\bSwitch\//i, "Switch"],
  [/\bPS[45]\//i, "PlayStation"],
  [/\bXbox(One|SeriesX)?\//i, "Xbox"],
  [/\bMac\//i, "Mac"],
  [/\bLinux\//i, "Linux"],
];

const CHAPTER_STARTS: Array<[number, number]> = [
  [39, 7],
  [33, 6],
  [28, 5],
  [23, 4],
  [19, 3],
  [11, 2],
];

function platformOf(userAgent: string): Platform {
  for (const [pattern, platform] of PLATFORM_PATTERNS) {
    if (pattern.test(userAgent)) return platform;
  }
  return "Windows";
}

function seasonOf(major: number, minor: number): number {
  if (major === 1) return minor >= 11 ? 2 : 1;
  return major;
}

function chapterOf(season: number): number {
  for (const [firstSeason, chapter] of CHAPTER_STARTS) {
    if (season >= firstSeason) return chapter;
  }
  return 1;
}

export function parseBuild(userAgent: string | undefined | null): BuildInfo {
  const raw = userAgent ?? "";
  const changelist = Number(raw.match(/-CL-(\d+)/i)?.[1] ?? 0);
  const release = raw.match(/\+\+Fortnite\+Release-(\d+)\.(\d+)(?:\.(\d+))?/i);

  let parts: [number, number, number] | null = null;
  if (release) parts = [Number(release[1]), Number(release[2]), Number(release[3] ?? 0)];
  else if (CHANGELIST_VERSIONS[changelist]) parts = CHANGELIST_VERSIONS[changelist];

  const [major, minor, patch] = parts ?? [1, 0, 0];
  const season = seasonOf(major, minor);

  return {
    major,
    minor,
    patch,
    version: patch ? `${major}.${minor}.${patch}` : `${major}.${minor}`,
    season,
    chapter: chapterOf(season),
    changelist,
    platform: platformOf(raw),
    known: parts !== null,
  };
}

export function atLeast(build: BuildInfo, major: number, minor = 0, patch = 0): boolean {
  if (build.major !== major) return build.major > major;
  if (build.minor !== minor) return build.minor > minor;
  return build.patch >= patch;
}

export function hasAthenaProfile(build: BuildInfo): boolean {
  return atLeast(build, 1, 8);
}

export function usesCommonProfiles(build: BuildInfo): boolean {
  return atLeast(build, 3, 5);
}

export function mtxProfileId(build: BuildInfo): "common_core" | "profile0" {
  return usesCommonProfiles(build) ? "common_core" : "profile0";
}

export function mtxPlatform(platform: Platform): string {
  switch (platform) {
    case "PlayStation":
      return "PSN";
    case "Xbox":
      return "Live";
    case "Switch":
      return "Nintendo";
    case "Android":
    case "IOS":
      return "EpicAndroid";
    default:
      return "EpicPC";
  }
}
