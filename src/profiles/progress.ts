import { store } from "../storage/store";

export interface SeasonProgress {
  level: number;
  xp: number;
  bookLevel: number;
  bookXp: number;
  bookPurchased: boolean;
}

interface AccountProgress {
  seasons: Record<string, SeasonProgress>;
}

function freshSeason(): SeasonProgress {
  return { level: 1, xp: 0, bookLevel: 1, bookXp: 0, bookPurchased: false };
}

export function seasonProgress(accountId: string, season: number): SeasonProgress {
  const progress = store.getProgress<AccountProgress>(accountId, { seasons: {} });
  return { ...freshSeason(), ...progress.seasons[String(season)] };
}

export function saveSeasonProgress(accountId: string, season: number, value: SeasonProgress) {
  const progress = store.getProgress<AccountProgress>(accountId, { seasons: {} });
  progress.seasons[String(season)] = value;
  store.saveProgress(accountId, progress);
}

export function seasonStats(progress: SeasonProgress, season: number): Record<string, unknown> {
  return {
    season_num: season,
    level: progress.level,
    xp: progress.xp,
    book_level: progress.bookLevel,
    book_xp: progress.bookXp,
    book_purchased: progress.bookPurchased,
  };
}
