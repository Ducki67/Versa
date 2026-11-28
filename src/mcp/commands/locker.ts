import { errors } from "../../core/errors";
import { applyVariants, isSlotName, LOCKER_ITEM_ID, SLOTS, type SlotName, type VariantUpdate } from "../../profiles/locker";
import type { ProfileSession } from "../../profiles/session";
import type { Command, CommandContext } from "../context";

interface LockerSlot {
  items: string[];
  activeVariants?: unknown[];
}

function requireSlot(value: unknown): SlotName {
  if (!isSlotName(value)) throw errors.invalidPayload(`Invalid slot ${String(value)}`);
  return value;
}

function requireOwned(session: ProfileSession, itemId: string) {
  if (itemId && !session.item(itemId)) throw errors.itemNotFound(itemId);
}

function variantUpdates(value: unknown): VariantUpdate[] {
  return Array.isArray(value) ? (value as VariantUpdate[]).filter((entry) => entry && typeof entry.channel === "string") : [];
}

function slotIndexes(slot: SlotName, index: number): number[] {
  const size = SLOTS[slot].size;
  if (size === 1) return [0];
  if (index === -1) return Array.from({ length: size }, (_, position) => position);
  if (!Number.isInteger(index) || index < 0 || index >= size) throw errors.invalidPayload(`Invalid index ${index} for ${slot}`);
  return [index];
}

function setFavorite(session: ProfileSession, slot: SlotName, itemId: string, indexes: number[]) {
  const { stat, size } = SLOTS[slot];
  if (size === 1) {
    session.setStat(stat, itemId);
    return;
  }
  const current = session.stat<unknown>(stat, []);
  const values = Array.isArray(current) ? [...(current as string[])] : [];
  while (values.length < size) values.push("");
  for (const index of indexes) values[index] = itemId;
  session.setStat(stat, values);
}

function setLockerSlot(session: ProfileSession, lockerId: string, slot: SlotName, itemId: string, indexes: number[]) {
  const locker = session.item(lockerId);
  if (!locker) return;
  const data = (locker.attributes.locker_slots_data ?? { slots: {} }) as { slots: Record<string, LockerSlot> };
  const size = SLOTS[slot].size;
  const entry = data.slots[slot] ?? { items: Array<string>(size).fill("") };
  while (entry.items.length < size) entry.items.push("");
  for (const index of indexes) entry.items[index] = itemId;
  data.slots[slot] = entry;
  session.setItemAttribute(lockerId, "locker_slots_data", data);
}

function updateVariants(session: ProfileSession, itemId: string, updates: VariantUpdate[]) {
  const item = itemId ? session.item(itemId) : undefined;
  if (item && applyVariants(item, updates)) session.setItemAttribute(itemId, "variants", item.attributes.variants);
}

function equip(context: CommandContext, slotValue: unknown, itemId: string, index: number, variants: unknown) {
  const session = context.profile;
  const slot = requireSlot(slotValue);
  requireOwned(session, itemId);
  const indexes = slotIndexes(slot, index);
  setFavorite(session, slot, itemId, indexes);
  setLockerSlot(session, LOCKER_ITEM_ID, slot, itemId, indexes);
  updateVariants(session, itemId, variantUpdates(variants));
}

const EquipBattleRoyaleCustomization: Command = (context) => {
  equip(context, context.body.slotName, context.string("itemToSlot"), context.number("indexWithinSlot"), context.body.variantUpdates);
};

const BulkEquipBattleRoyaleCustomization: Command = (context) => {
  const entries = Array.isArray(context.body.loadoutData) ? (context.body.loadoutData as Array<Record<string, unknown>>) : [];
  for (const entry of entries) {
    const index = typeof entry.indexWithinSlot === "number" ? entry.indexWithinSlot : 0;
    equip(context, entry.slotName, typeof entry.itemToSlot === "string" ? entry.itemToSlot : "", index, entry.variantUpdates);
  }
};

const SetCosmeticLockerSlot: Command = (context) => {
  const session = context.profile;
  const lockerId = context.string("lockerItem", LOCKER_ITEM_ID);
  if (!session.item(lockerId)) throw errors.itemNotFound(lockerId);
  const slot = requireSlot(context.body.category);
  const itemId = context.string("itemToSlot");
  requireOwned(session, itemId);
  const indexes = slotIndexes(slot, context.number("slotIndex"));
  setLockerSlot(session, lockerId, slot, itemId, indexes);
  setFavorite(session, slot, itemId, indexes);
  updateVariants(session, itemId, variantUpdates(context.body.variantUpdates));
};

const SetCosmeticLockerBanner: Command = (context) => {
  const session = context.profile;
  const lockerId = context.string("lockerItem", LOCKER_ITEM_ID);
  if (!session.item(lockerId)) throw errors.itemNotFound(lockerId);
  const icon = context.string("bannerIconTemplateName");
  const color = context.string("bannerColorTemplateName");
  session.setItemAttribute(lockerId, "banner_icon_template", icon);
  session.setItemAttribute(lockerId, "banner_color_template", color);
  session.setStat("banner_icon", icon);
  session.setStat("banner_color", color);
};

const SetCosmeticLockerName: Command = (context) => {
  const lockerId = context.string("lockerItem", LOCKER_ITEM_ID);
  if (!context.profile.item(lockerId)) throw errors.itemNotFound(lockerId);
  context.profile.setItemAttribute(lockerId, "locker_name", context.string("name").slice(0, 32));
};

const SetBattleRoyaleBanner: Command = (context) => {
  const icon = context.string("homebaseBannerIconId");
  const color = context.string("homebaseBannerColorId");
  context.profile.setStat("banner_icon", icon);
  context.profile.setStat("banner_color", color);
  if (context.profile.item(LOCKER_ITEM_ID)) {
    context.profile.setItemAttribute(LOCKER_ITEM_ID, "banner_icon_template", icon);
    context.profile.setItemAttribute(LOCKER_ITEM_ID, "banner_color_template", color);
  }
};

const PutModularCosmeticLoadout: Command = (context) => {
  const loadoutType = context.string("loadoutType");
  const presetId = context.number("presetId");
  if (!loadoutType) throw errors.invalidPayload("loadoutType is required");
  let loadoutData: unknown = context.body.loadoutData;
  if (typeof loadoutData === "string") {
    try {
      loadoutData = JSON.parse(loadoutData);
    } catch {
      throw errors.invalidPayload("loadoutData is not valid JSON");
    }
  }
  const presets = { ...context.profile.stat<Record<string, Record<string, unknown>>>("loadout_presets", {}) };
  presets[loadoutType] = { ...presets[loadoutType], [String(presetId)]: loadoutData };
  context.profile.setStat("loadout_presets", presets);
};

const SetRandomCosmeticLoadoutFlag: Command = (context) => {
  context.profile.setStat("use_random_loadout", context.boolean("random"));
};

export const lockerCommands: Record<string, Command> = {
  EquipBattleRoyaleCustomization,
  BulkEquipBattleRoyaleCustomization,
  SetCosmeticLockerSlot,
  SetCosmeticLockerBanner,
  SetCosmeticLockerName,
  SetBattleRoyaleBanner,
  PutModularCosmeticLoadout,
  SetRandomCosmeticLoadoutFlag,
};
