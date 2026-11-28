import { hasAthenaProfile, mtxPlatform } from "../../core/build";
import { nowIso } from "../../core/ids";
import { cosmeticItem } from "../../profiles/locker";
import type { Command } from "../context";

const MFA_REWARD = "AthenaDance:EID_BoogieDown";

interface NamedCounter {
  currentCount: number;
  lastIncrementedTime: string;
}

function sameUtcDay(left: string, right: string): boolean {
  return left.slice(0, 10) === right.slice(0, 10);
}

const QueryProfile: Command = () => {};

const ClientQuestLogin: Command = (context) => {
  const questManager = context.profile.stat<Record<string, unknown> | null>("quest_manager", null);
  if (!questManager) return;
  const now = nowIso();
  if (sameUtcDay(String(questManager.dailyLoginInterval ?? ""), now)) return;
  context.profile.setStat("quest_manager", { ...questManager, dailyLoginInterval: now, dailyQuestRerolls: 1 });
};

const MarkItemSeen: Command = (context) => {
  for (const itemId of context.strings("itemIds")) {
    if (context.profile.item(itemId)) context.profile.setItemAttribute(itemId, "item_seen", true);
  }
};

const SetItemFavoriteStatus: Command = (context) => {
  const itemId = context.string("targetItemId");
  if (context.profile.item(itemId)) context.profile.setItemAttribute(itemId, "favorite", context.boolean("bFavorite"));
};

const SetItemFavoriteStatusBatch: Command = (context) => {
  const itemIds = context.strings("itemIds");
  const statuses = Array.isArray(context.body.itemFavStatus) ? (context.body.itemFavStatus as unknown[]) : [];
  itemIds.forEach((itemId, index) => {
    if (context.profile.item(itemId)) context.profile.setItemAttribute(itemId, "favorite", statuses[index] === true);
  });
};

const SetItemArchivedStatusBatch: Command = (context) => {
  const archived = context.boolean("archived");
  for (const itemId of context.strings("itemIds")) {
    if (context.profile.item(itemId)) context.profile.setItemAttribute(itemId, "archived", archived);
  }
};

const MarkNewQuestNotificationSent: Command = (context) => {
  for (const itemId of context.strings("itemIds")) {
    if (context.profile.item(itemId)) context.profile.setItemAttribute(itemId, "sent_new_notification", true);
  }
};

const SetMtxPlatform: Command = (context) => {
  context.profile.setStat("current_mtx_platform", context.string("newPlatform", mtxPlatform(context.build.platform)));
};

const SetAffiliateName: Command = (context) => {
  context.profile.setStat("mtx_affiliate", context.string("affiliateName"));
  context.profile.setStat("mtx_affiliate_set_time", nowIso());
};

const SetReceiveGiftsEnabled: Command = (context) => {
  context.profile.setStat("allowed_to_receive_gifts", context.boolean("bReceiveGifts", true));
};

const IncrementNamedCounterStat: Command = (context) => {
  const counterName = context.string("counterName");
  if (!counterName) return;
  const counters = { ...context.profile.stat<Record<string, NamedCounter>>("named_counters", {}) };
  const currentCount = (counters[counterName]?.currentCount ?? 0) + 1;
  counters[counterName] = { currentCount, lastIncrementedTime: nowIso() };
  context.profile.setStat("named_counters", counters);
};

const SetHomebaseName: Command = (context) => {
  const name = context.string("homebaseName").slice(0, 32);
  if (context.profile.profileId === "profile0") {
    context.profile.setStat("homebase", { ...context.profile.stat<Record<string, unknown>>("homebase", {}), townName: name });
  } else {
    context.profile.setStat("homebase_name", name);
  }
};

const SetHomebaseBanner: Command = (context) => {
  const icon = context.string("homebaseBannerIconId");
  const color = context.string("homebaseBannerColorId");
  if (context.profile.profileId === "profile0") {
    context.profile.setStat("homebase", { ...context.profile.stat<Record<string, unknown>>("homebase", {}), bannerIconId: icon, bannerColorId: color });
  } else {
    context.profile.setStat("banner_icon", icon);
    context.profile.setStat("banner_color", color);
  }
};

const SetPartyAssistQuest: Command = (context) => {
  context.profile.setStat("party_assist_quest", context.string("questToPinAsPartyAssist"));
};

const AthenaPinQuest: Command = (context) => {
  context.profile.setStat("pinned_quest", context.string("pinnedQuest"));
};

const SetPinnedQuests: Command = (context) => {
  const settings = context.profile.stat<Record<string, unknown>>("client_settings", {});
  context.profile.setStat("client_settings", { ...settings, pinnedQuestInstances: context.strings("pinnedQuestIds") });
};

const RemoveGiftBox: Command = (context) => {
  const single = context.string("giftBoxItemId");
  const itemIds = single ? [single] : context.strings("giftBoxItemIds");
  for (const itemId of itemIds) {
    if (context.profile.item(itemId)?.templateId.toLowerCase().startsWith("giftbox:")) context.profile.removeItem(itemId);
  }
};

const ClaimMfaEnabled: Command = (context) => {
  if (!hasAthenaProfile(context.build)) return;
  const athena = context.open("athena");
  if (!athena.owns(MFA_REWARD)) {
    const item = cosmeticItem(MFA_REWARD, [], false);
    athena.addItem(item.templateId, item.attributes, 1, MFA_REWARD);
  }
  athena.setStat("mfa_reward_claimed", true);
};

const SetForcedIntroPlayed: Command = (context) => {
  const name = context.string("forcedIntroName");
  if (name) context.profile.setStat("forced_intro_played", name);
};

const acknowledged: Command = () => {};

export const profileCommands: Record<string, Command> = {
  QueryProfile,
  QueryPublicProfile: QueryProfile,
  ClientQuestLogin,
  MarkItemSeen,
  SetItemFavoriteStatus,
  SetItemFavoriteStatusBatch,
  SetItemArchivedStatusBatch,
  MarkNewQuestNotificationSent,
  SetMtxPlatform,
  SetAffiliateName,
  SetReceiveGiftsEnabled,
  IncrementNamedCounterStat,
  SetHomebaseName,
  SetHomebaseBanner,
  SetPartyAssistQuest,
  AthenaPinQuest,
  SetPinnedQuests,
  RemoveGiftBox,
  ClaimMfaEnabled,
  SetForcedIntroPlayed,
  RefreshExpeditions: acknowledged,
  GetMcpTimeForLogin: acknowledged,
  ClaimLoginReward: acknowledged,
  ClaimImportFriendsReward: acknowledged,
  VerifyRealMoneyPurchase: acknowledged,
  RedeemRealMoneyPurchases: acknowledged,
  PopulatePrerolledOffers: acknowledged,
  RequestRestedStateIncrease: acknowledged,
  UpdateQuestClientObjectives: acknowledged,
  SetSeasonPassAutoClaim: acknowledged,
  SetLoadoutShuffleEnabled: acknowledged,
  SetHeroCosmeticVariants: acknowledged,
  SetActiveArchetype: acknowledged,
  IssueFriendCode: acknowledged,
};
