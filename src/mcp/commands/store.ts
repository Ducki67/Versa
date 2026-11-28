import { BUNDLE_TIERS } from "../../battlepass/seasons";
import { hasAthenaProfile, mtxProfileId, usesCommonProfiles } from "../../core/build";
import { errors } from "../../core/errors";
import { newGuid, nowIso } from "../../core/ids";
import { cosmeticItem } from "../../profiles/locker";
import { saveSeasonProgress, seasonProgress, seasonStats, type SeasonProgress } from "../../profiles/progress";
import type { ProfileSession } from "../../profiles/session";
import { spend } from "../../profiles/wallet";
import { findOffer, type CatalogOffer } from "../../shop/catalog";
import { store } from "../../storage/store";
import { sendToAccount } from "../../xmpp/server";
import type { Command, CommandContext } from "../context";

const MAX_GIFT_RECEIVERS = 10;

interface LootEntry {
  itemType: string;
  itemGuid: string;
  itemProfile: string;
  quantity: number;
}

function requireOffer(context: CommandContext): CatalogOffer {
  const offerId = context.string("offerId");
  const offer = findOffer(offerId, context.build);
  if (!offer) throw errors.offerNotFound(offerId);
  return offer;
}

function checkExpectedPrice(context: CommandContext, total: number) {
  const expected = context.body.expectedTotalPrice;
  if (typeof expected === "number" && expected !== total) throw errors.priceMismatch(expected, total);
}

function grantCosmetics(athena: ProfileSession, templateIds: string[]): LootEntry[] {
  return templateIds.map((templateId) => {
    const item = cosmeticItem(templateId, [], false);
    athena.addItem(templateId, item.attributes, 1, templateId);
    return { itemType: templateId, itemGuid: templateId, itemProfile: "athena", quantity: 1 };
  });
}

function recordPurchase(wallet: ProfileSession, offerId: string, totalMtxPaid: number, lootResult: LootEntry[]) {
  const history = wallet.stat<{ purchases?: unknown[] }>("mtx_purchase_history", {});
  const purchases = Array.isArray(history.purchases) ? history.purchases : [];
  wallet.setStat("mtx_purchase_history", {
    ...history,
    purchases: [
      ...purchases,
      { purchaseId: newGuid(), offerId, purchaseDate: nowIso(), freeRefundEligible: false, fulfillments: [], lootResult, totalMtxPaid, metadata: {}, gameContext: "" },
    ],
  });
}

function nextSeasonProgress(context: CommandContext, offer: Extract<CatalogOffer, { kind: "battlepass" }>, quantity: number): SeasonProgress {
  const { pass } = offer;
  const progress = seasonProgress(context.accountId, pass.season);
  switch (offer.product) {
    case "pass":
    case "bundle":
      if (progress.bookPurchased) throw errors.alreadyOwned();
      progress.bookPurchased = true;
      if (offer.product === "bundle") progress.bookLevel = Math.min(pass.tiers, progress.bookLevel + BUNDLE_TIERS);
      break;
    case "tier":
      if (progress.bookLevel + quantity > pass.tiers) throw errors.invalidPayload(`Cannot go past tier ${pass.tiers}`);
      progress.bookLevel += quantity;
      break;
  }
  return progress;
}

function applySeasonProgress(context: CommandContext, season: number, progress: SeasonProgress) {
  saveSeasonProgress(context.accountId, season, progress);
  const athena = context.open("athena");
  for (const [name, value] of Object.entries(seasonStats(progress, season))) athena.setStat(name, value);
}

const PurchaseCatalogEntry: Command = (context) => {
  if (!hasAthenaProfile(context.build)) throw errors.forbidden("This build has no Battle Royale store");
  const offer = requireOffer(context);
  const quantity = offer.kind === "battlepass" && offer.product === "tier" ? Math.max(1, Math.floor(context.number("purchaseQuantity", 1))) : 1;
  const total = offer.price * quantity;
  checkExpectedPrice(context, total);

  const wallet = context.open(mtxProfileId(context.build));
  let lootResult: LootEntry[] = [];

  if (offer.kind === "item") {
    const athena = context.open("athena");
    if (offer.grants.every((templateId) => athena.owns(templateId))) throw errors.alreadyOwned();
    spend(wallet, total);
    lootResult = grantCosmetics(athena, offer.grants.filter((templateId) => !athena.owns(templateId)));
  } else {
    const progress = nextSeasonProgress(context, offer, quantity);
    spend(wallet, total);
    applySeasonProgress(context, offer.pass.season, progress);
  }

  recordPurchase(wallet, offer.offerId, total, lootResult);
  context.notifications.push({ type: "CatalogPurchase", primary: true, lootResult: { items: lootResult } });
};

const GiftCatalogEntry: Command = (context) => {
  if (!usesCommonProfiles(context.build)) throw errors.giftNotAllowed("Gifting is not available on this build");
  const offer = requireOffer(context);
  if (offer.kind !== "item") throw errors.giftNotAllowed("This offer cannot be gifted");

  const receivers = [...new Set(context.strings("receiverAccountIds"))];
  if (receivers.length === 0 || receivers.length > MAX_GIFT_RECEIVERS) throw errors.invalidPayload("Invalid gift receivers");
  if (receivers.includes(context.accountId)) throw errors.giftNotAllowed("You cannot gift yourself");

  const total = offer.price * receivers.length;
  checkExpectedPrice(context, total);

  const targets = receivers.map((receiverId) => {
    if (!store.getAccount(receiverId)) throw errors.giftNotAllowed(`Account ${receiverId} does not exist`);
    const core = context.open("common_core", receiverId);
    const athena = context.open("athena", receiverId);
    if (!core.stat<boolean>("allowed_to_receive_gifts", true)) throw errors.giftNotAllowed(`Account ${receiverId} does not accept gifts`);
    if (offer.grants.every((templateId) => athena.owns(templateId))) throw errors.giftNotAllowed(`Account ${receiverId} already owns this item`);
    return { receiverId, core, athena };
  });

  spend(context.open("common_core"), total);

  const giftBox = context.string("giftWrapTemplateId") || "GiftBox:gb_default";
  const message = context.string("personalMessage").slice(0, 100);
  for (const { receiverId, core, athena } of targets) {
    const lootList = grantCosmetics(athena, offer.grants.filter((templateId) => !athena.owns(templateId)));
    core.addItem(giftBox, { fromAccountId: context.accountId, lootList, params: { userMessage: message }, level: 1, giftedOn: nowIso() });
    sendToAccount(receiverId, { type: "com.epicgames.gift.received", payload: {}, timestamp: nowIso() });
  }

  const sender = context.open("common_core");
  const history = sender.stat<{ num_sent?: number; sentTo?: Record<string, string> }>("gift_history", {});
  const sentTo = { ...history.sentTo };
  for (const receiverId of receivers) sentTo[receiverId] = nowIso();
  sender.setStat("gift_history", { ...history, num_sent: (history.num_sent ?? 0) + receivers.length, sentTo });
};

export const storeCommands: Record<string, Command> = {
  PurchaseCatalogEntry,
  GiftCatalogEntry,
};
