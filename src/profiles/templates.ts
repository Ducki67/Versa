import { config } from "../config";
import { mtxPlatform, type BuildInfo } from "../core/build";
import { newGuid, nowIso } from "../core/ids";
import type { ProfileDocument, ProfileItem } from "../storage/store";
import { emptyFavorites, fullLockerItems, LOCKER_ITEM_ID, lockerItem, starterItems } from "./locker";

export const DEFAULT_BANNER_ICON = "StandardBanner1";
export const DEFAULT_BANNER_COLOR = "DefaultColor1";

const NEVER = "0001-01-01T00:00:00.000Z";

interface Template {
  items: () => Record<string, ProfileItem>;
  stats: Record<string, unknown>;
}

export const KNOWN_PROFILES = new Set([
  "athena",
  "common_core",
  "common_public",
  "campaign",
  "profile0",
  "metadata",
  "theater0",
  "outpost0",
  "collection_book_people0",
  "collection_book_schematics0",
  "collections",
  "creative",
  "recycle_bin",
]);

function bannerItems(): Record<string, ProfileItem> {
  const items: Record<string, ProfileItem> = {};
  for (let index = 1; index <= 31; index++) {
    items[newGuid()] = { templateId: `HomebaseBannerIcon:StandardBanner${index}`, attributes: { item_seen: true }, quantity: 1 };
  }
  for (let index = 1; index <= 21; index++) {
    items[newGuid()] = { templateId: `HomebaseBannerColor:DefaultColor${index}`, attributes: { item_seen: true }, quantity: 1 };
  }
  return items;
}

function currencyItem(build: BuildInfo): Record<string, ProfileItem> {
  return {
    [newGuid()]: { templateId: "Currency:MtxPurchased", attributes: { platform: mtxPlatform(build.platform) }, quantity: config.startingVbucks },
  };
}

function walletStats(build: BuildInfo): Record<string, unknown> {
  return {
    current_mtx_platform: mtxPlatform(build.platform),
    mtx_purchase_history: { refundsUsed: 0, refundCredits: 3, purchases: [] },
    mtx_affiliate: "",
    mtx_affiliate_set_time: NEVER,
    in_app_purchases: { receipts: [], ignoredReceipts: [], fulfillmentCounts: {} },
    daily_purchases: { lastInterval: NEVER, purchaseList: {} },
    weekly_purchases: { lastInterval: NEVER, purchaseList: {} },
    monthly_purchases: { lastInterval: NEVER, purchaseList: {} },
    gift_history: { num_sent: 0, sentTo: {}, num_received: 0, receivedFrom: {}, gifts: [] },
    allowed_to_send_gifts: true,
    allowed_to_receive_gifts: true,
    mfa_enabled: true,
  };
}

function homebase(): Record<string, unknown> {
  return { townName: "", bannerIconId: DEFAULT_BANNER_ICON, bannerColorId: DEFAULT_BANNER_COLOR, flagPattern: -1, flagColor: -1 };
}

function athena(): Template {
  return {
    items: () => ({
      ...(config.fullLocker ? fullLockerItems() : starterItems()),
      [LOCKER_ITEM_ID]: lockerItem(DEFAULT_BANNER_ICON, DEFAULT_BANNER_COLOR),
    }),
    stats: {
      ...emptyFavorites(),
      season_num: 0,
      level: 1,
      xp: 0,
      accountLevel: 1,
      book_level: 1,
      book_xp: 0,
      book_purchased: false,
      lifetime_wins: 0,
      season_match_boost: 0,
      season_friend_match_boost: 0,
      rested_xp: 0,
      rested_xp_mult: 1,
      rested_xp_exchange: 1,
      rested_xp_overflow: 0,
      rested_xp_golden_path_granted: 0,
      banner_icon: DEFAULT_BANNER_ICON,
      banner_color: DEFAULT_BANNER_COLOR,
      favorite_victorypose: "",
      favorite_consumableemote: "",
      favorite_callingcard: "",
      favorite_spray: [],
      favorite_hat: "",
      favorite_battlebus: "",
      favorite_vehicledeco: "",
      favorite_mapmarker: "",
      quest_manager: { dailyLoginInterval: NEVER, dailyQuestRerolls: 1 },
      past_seasons: [],
      inventory_limit_bonus: 0,
      daily_rewards: {},
      competitive_identity: {},
      party_assist_quest: "",
      pinned_quest: "",
      mfa_reward_claimed: true,
      loadouts: [LOCKER_ITEM_ID],
      last_applied_loadout: LOCKER_ITEM_ID,
      active_loadout_index: 0,
      use_random_loadout: false,
    },
  };
}

function profile0(build: BuildInfo): Template {
  return {
    items: () => ({ ...currencyItem(build), ...bannerItems() }),
    stats: {
      ...walletStats(build),
      level: 1,
      xp: 0,
      homebase: homebase(),
      named_counters: {},
      quest_manager: { dailyLoginInterval: NEVER, dailyQuestRerolls: 1 },
      client_settings: { pinnedQuestInstances: [] },
      gameplay_stats: [],
      mode_loadouts: [],
      player_loadout: { bPlayerIsNew: true, pinnedSchematicInstances: [], zonesCompleted: 0 },
      collection_book: { pages: [], maxBookXpLevelAchieved: 0 },
      daily_rewards: { nextDefaultReward: 0, totalDaysLoggedIn: 0, lastClaimDate: NEVER, additionalSchedules: {} },
    },
  };
}

function commonCore(build: BuildInfo): Template {
  return {
    items: () => ({ ...currencyItem(build), ...bannerItems() }),
    stats: {
      ...walletStats(build),
      survey_data: {},
      personal_offers: {},
      intro_game_played: true,
      import_friends_claimed: {},
      undo_cooldowns: [],
      undo_timeout: NEVER,
      ban_history: {},
      ban_status: { bRequiresUserAck: false, banReasons: [], bBanHasStarted: false, banStartTimeUtc: null, banDurationDays: null, additionalInfo: "", exploitProgramName: "", competitiveBanReason: "None" },
      forced_intro_played: "Coconut",
    },
  };
}

function campaign(): Template {
  return {
    items: () => ({}),
    stats: {
      level: 1,
      xp: 0,
      quest_manager: { dailyLoginInterval: NEVER, dailyQuestRerolls: 1 },
      client_settings: { pinnedQuestInstances: [] },
      mode_loadouts: [],
      gameplay_stats: [],
      research_levels: { technology: 0, fortitude: 0, offense: 0, resistance: 0 },
      selected_hero_loadout: "",
      daily_rewards: { nextDefaultReward: 0, totalDaysLoggedIn: 0, lastClaimDate: NEVER, additionalSchedules: {} },
    },
  };
}

function contents(profileId: string, build: BuildInfo): Template {
  switch (profileId) {
    case "athena":
      return athena();
    case "profile0":
      return profile0(build);
    case "common_core":
      return commonCore(build);
    case "common_public":
      return { items: () => ({}), stats: { banner_icon: DEFAULT_BANNER_ICON, banner_color: DEFAULT_BANNER_COLOR, homebase_name: "" } };
    case "campaign":
      return campaign();
    case "theater0":
      return { items: () => ({}), stats: { player_loadout: { bPlayerIsNew: true, pinnedSchematicInstances: [], zonesCompleted: 0 } } };
    default:
      return { items: () => ({}), stats: {} };
  }
}

export function createProfile(accountId: string, profileId: string, build: BuildInfo): ProfileDocument {
  const now = nowIso();
  const template = contents(profileId, build);
  return {
    _id: `${accountId}_${profileId}`,
    created: now,
    updated: now,
    rvn: 1,
    wipeNumber: 1,
    accountId,
    profileId,
    version: "versa",
    items: template.items(),
    stats: { attributes: template.stats },
    commandRevision: 0,
  };
}

export function missingDefaults(profileId: string, build: BuildInfo): Record<string, unknown> {
  return contents(profileId, build).stats;
}
