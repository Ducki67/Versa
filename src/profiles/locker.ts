import { FULL_LOCKER, type FullLockerVariant } from "../data/full-locker";
import type { ProfileItem } from "../storage/store";

export const LOCKER_ITEM_ID = "sandbox_loadout";
export const LOCKER_TEMPLATE_ID = "CosmeticLocker:cosmeticlocker_athena";

export const STARTER_COSMETICS = [
  "AthenaPickaxe:DefaultPickaxe",
  "AthenaGlider:DefaultGlider",
  "AthenaDance:EID_DanceMoves",
];

export type SlotName =
  | "Character"
  | "Backpack"
  | "Pickaxe"
  | "Glider"
  | "SkyDiveContrail"
  | "MusicPack"
  | "LoadingScreen"
  | "Dance"
  | "ItemWrap";

interface SlotDefinition {
  stat: string;
  size: number;
}

export const SLOTS: Record<SlotName, SlotDefinition> = {
  Character: { stat: "favorite_character", size: 1 },
  Backpack: { stat: "favorite_backpack", size: 1 },
  Pickaxe: { stat: "favorite_pickaxe", size: 1 },
  Glider: { stat: "favorite_glider", size: 1 },
  SkyDiveContrail: { stat: "favorite_skydivecontrail", size: 1 },
  MusicPack: { stat: "favorite_musicpack", size: 1 },
  LoadingScreen: { stat: "favorite_loadingscreen", size: 1 },
  Dance: { stat: "favorite_dance", size: 6 },
  ItemWrap: { stat: "favorite_itemwraps", size: 7 },
};

export function isSlotName(value: unknown): value is SlotName {
  return typeof value === "string" && Object.hasOwn(SLOTS, value);
}

export interface VariantUpdate {
  channel: string;
  active: string;
  owned?: string[];
}

export function cosmeticItem(templateId: string, variants: FullLockerVariant[] = [], seen = true): ProfileItem {
  return {
    templateId,
    attributes: {
      max_level_bonus: 0,
      level: 1,
      item_seen: seen,
      xp: 0,
      variants: variants.map((variant) => ({ ...variant, owned: [...variant.owned] })),
      favorite: false,
    },
    quantity: 1,
  };
}

export function fullLockerItems(): Record<string, ProfileItem> {
  const items: Record<string, ProfileItem> = {};
  for (const entry of FULL_LOCKER) items[entry.templateId] = cosmeticItem(entry.templateId, entry.variants);
  return items;
}

export function starterItems(): Record<string, ProfileItem> {
  const items: Record<string, ProfileItem> = {};
  for (const templateId of STARTER_COSMETICS) items[templateId] = cosmeticItem(templateId);
  return items;
}

function emptySlot(size: number) {
  return { items: Array<string>(size).fill(""), activeVariants: Array<null>(size).fill(null) };
}

export function lockerItem(bannerIcon: string, bannerColor: string): ProfileItem {
  const slots: Record<string, ReturnType<typeof emptySlot>> = {};
  for (const [name, slot] of Object.entries(SLOTS)) slots[name] = emptySlot(slot.size);
  return {
    templateId: LOCKER_TEMPLATE_ID,
    attributes: {
      locker_slots_data: { slots },
      use_count: 0,
      banner_icon_template: bannerIcon,
      banner_color_template: bannerColor,
      locker_name: "",
      item_seen: true,
      favorite: false,
    },
    quantity: 1,
  };
}

export function emptyFavorites(): Record<string, unknown> {
  const favorites: Record<string, unknown> = {};
  for (const slot of Object.values(SLOTS)) favorites[slot.stat] = slot.size > 1 ? Array<string>(slot.size).fill("") : "";
  return favorites;
}

export function applyVariants(item: ProfileItem, updates: VariantUpdate[]): boolean {
  if (updates.length === 0) return false;
  const variants = Array.isArray(item.attributes.variants) ? (item.attributes.variants as VariantUpdate[]) : [];
  for (const update of updates) {
    if (!update?.channel) continue;
    const existing = variants.find((variant) => variant.channel === update.channel);
    if (existing) existing.active = update.active;
    else variants.push({ channel: update.channel, active: update.active, owned: update.owned ?? [update.active] });
  }
  item.attributes.variants = variants;
  return true;
}
