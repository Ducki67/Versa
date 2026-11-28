export interface Bucket {
  buildUniqueId: string;
  region: string;
  playlist: string;
}

const NUMBERED_PLAYLISTS: Record<string, string> = {
  "2": "Playlist_DefaultSolo",
  "9": "Playlist_DefaultSquad",
  "10": "Playlist_DefaultDuo",
  "11": "Playlist_50v50",
};

const DEFAULT_REGION = "NAE";
const DEFAULT_PLAYLIST = "Playlist_DefaultSolo";

export function playlistName(raw: string): string {
  if (!raw || raw === "*") return DEFAULT_PLAYLIST;
  if (/^\d+$/.test(raw)) return NUMBERED_PLAYLISTS[raw] ?? `Playlist_${raw}`;
  return raw.toLowerCase().startsWith("playlist_") ? `Playlist_${raw.slice("playlist_".length)}` : raw;
}

export function parseBucket(bucketId: string | undefined, fallbackBuildId: string): Bucket {
  const [buildUniqueId, , region, playlist] = (bucketId ?? "").split(":");
  return {
    buildUniqueId: buildUniqueId || fallbackBuildId,
    region: (region || DEFAULT_REGION).toUpperCase(),
    playlist: playlistName(playlist ?? ""),
  };
}

export function sameName(left: string | undefined, right: string | undefined): boolean {
  return (left ?? "").toLowerCase() === (right ?? "").toLowerCase();
}
