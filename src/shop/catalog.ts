import { hasAthenaProfile, type BuildInfo } from "../core/build";
import {
  BATTLE_BUNDLE_PRICE,
  BATTLE_BUNDLE_REGULAR_PRICE,
  BATTLE_PASS_PRICE,
  seasonPass,
  TIER_PRICE,
  type SeasonPass,
} from "../battlepass/seasons";
import { currentShop, rotationEnd, type ShopFormat, type ShopOffer, type ShopSection } from "./layout";

const FOREVER = "9999-12-31T23:59:59.999Z";

export type BattlePassProduct = "pass" | "bundle" | "tier";

export interface CatalogEntry {
  offerId: string;
  devName: string;
  offerType: "StaticPrice";
  prices: Array<Record<string, unknown>>;
  categories: string[];
  dailyLimit: number;
  weeklyLimit: number;
  monthlyLimit: number;
  refundable: boolean;
  appStoreId: string[];
  requirements: Array<{ requirementType: string; requiredId: string; minQuantity: number }>;
  metaInfo: Array<{ key: string; value: string }>;
  meta: Record<string, string>;
  catalogGroup: string;
  catalogGroupPriority: number;
  sortPriority: number;
  title: string;
  shortDescription: string;
  description: string;
  displayAssetPath: string;
  itemGrants: Array<{ templateId: string; quantity: number }>;
  giftInfo: { bIsEnabled: boolean; forcedGiftBoxTemplateId: string; purchaseRequirements: unknown[]; giftRecordIds: string[] };
  fulfillmentIds: string[];
  matchFilter: string;
  filterWeight: number;
}

export type CatalogOffer =
  | { kind: "item"; offerId: string; price: number; grants: string[]; entry: CatalogEntry }
  | { kind: "battlepass"; offerId: string; price: number; pass: SeasonPass; product: BattlePassProduct; entry: CatalogEntry };

interface Storefront {
  name: string;
  catalogEntries: CatalogEntry[];
}

export interface CatalogResponse {
  refreshIntervalHrs: number;
  dailyPurchaseHrs: number;
  expiration: string;
  storefronts: Storefront[];
}

function price(finalPrice: number, regularPrice = finalPrice): Record<string, unknown> {
  return {
    currencyType: "MtxCurrency",
    currencySubType: "",
    regularPrice,
    dynamicRegularPrice: -1,
    finalPrice,
    saleType: finalPrice < regularPrice ? "PercentOff" : undefined,
    saleExpiration: FOREVER,
    basePrice: finalPrice,
  };
}

function baseEntry(offerId: string, devName: string, cost: number, regularPrice = cost): CatalogEntry {
  return {
    offerId,
    devName,
    offerType: "StaticPrice",
    prices: [price(cost, regularPrice)],
    categories: [],
    dailyLimit: -1,
    weeklyLimit: -1,
    monthlyLimit: -1,
    refundable: false,
    appStoreId: [],
    requirements: [],
    metaInfo: [],
    meta: {},
    catalogGroup: "",
    catalogGroupPriority: 0,
    sortPriority: 0,
    title: "",
    shortDescription: "",
    description: "",
    displayAssetPath: "",
    itemGrants: [],
    giftInfo: { bIsEnabled: false, forcedGiftBoxTemplateId: "", purchaseRequirements: [], giftRecordIds: [] },
    fulfillmentIds: [],
    matchFilter: "",
    filterWeight: 0,
  };
}

function itemMeta(offer: ShopOffer, section: ShopSection, format: ShopFormat): Record<string, string> {
  const meta: Record<string, string> = { SectionId: section.id, TileSize: offer.tileSize };
  if (format >= 2 && offer.newDisplayAssetPath) meta.NewDisplayAssetPath = offer.newDisplayAssetPath;
  if (format === 3) {
    meta.LayoutId = `${section.id}.${offer.row}`;
    meta.AnalyticOfferGroupId = section.id;
  }
  return meta;
}

function itemEntry(offer: ShopOffer, section: ShopSection, format: ShopFormat, sortPriority: number): CatalogEntry {
  const catalogEntry = baseEntry(offer.offerId, `[VIRTUAL]${offer.grants.map((templateId) => `1 x ${templateId.split(":")[1]}`).join(", ")} for ${offer.price} MtxCurrency`, offer.price, offer.regularPrice);
  catalogEntry.itemGrants = offer.grants.map((templateId) => ({ templateId, quantity: 1 }));
  catalogEntry.requirements = offer.grants.map((templateId) => ({ requirementType: "DenyOnItemOwnership", requiredId: templateId, minQuantity: 1 }));
  catalogEntry.categories = format === 1 && section.id === "Featured" ? ["Panel 01"] : [];
  catalogEntry.meta = itemMeta(offer, section, format);
  catalogEntry.metaInfo = Object.entries(catalogEntry.meta).map(([key, value]) => ({ key, value }));
  catalogEntry.displayAssetPath = offer.displayAssetPath;
  catalogEntry.sortPriority = sortPriority;
  catalogEntry.refundable = true;
  catalogEntry.giftInfo.bIsEnabled = true;
  return catalogEntry;
}

function storefrontFor(section: ShopSection): string {
  return section.id === "Daily" ? "BRDailyStorefront" : "BRWeeklyStorefront";
}

function battlePassEntries(pass: SeasonPass): Array<{ product: BattlePassProduct; entry: CatalogEntry }> {
  const name = `BR.Season${pass.season}`;
  const deny = [{ requirementType: "DenyOnFulfillment", requiredId: pass.fulfillmentId, minQuantity: 1 }];
  const asset = (suffix: string) => `/Game/Catalog/DisplayAssets/DA_BR_Season${pass.season}_${suffix}.DA_BR_Season${pass.season}_${suffix}`;

  const battlePass = baseEntry(pass.battlePassOfferId, `${name}.BattlePass.01`, BATTLE_PASS_PRICE);
  battlePass.requirements = deny;
  battlePass.displayAssetPath = asset("BattlePass");
  battlePass.title = "Battle Pass";
  battlePass.fulfillmentIds = [pass.fulfillmentId];

  const tier = baseEntry(pass.tierOfferId, `${name}.SingleTier.01`, TIER_PRICE);
  tier.title = "Battle Pass Tier";

  const entries: Array<{ product: BattlePassProduct; entry: CatalogEntry }> = [
    { product: "pass", entry: battlePass },
    { product: "tier", entry: tier },
  ];

  if (pass.bundleOfferId) {
    const bundle = baseEntry(pass.bundleOfferId, `${name}.BattleBundle.01`, BATTLE_BUNDLE_PRICE, BATTLE_BUNDLE_REGULAR_PRICE);
    bundle.requirements = deny;
    bundle.displayAssetPath = asset("BattlePassWithLevels");
    bundle.title = "Battle Bundle";
    bundle.fulfillmentIds = [pass.fulfillmentId];
    entries.unshift({ product: "bundle", entry: bundle });
  }
  return entries;
}

export function buildCatalog(build: BuildInfo, now = Date.now()): CatalogResponse {
  const shop = currentShop(build, now);
  const storefronts = new Map<string, CatalogEntry[]>([
    ["BRWeeklyStorefront", []],
    ["BRDailyStorefront", []],
  ]);
  for (const section of shop.sections) {
    const entries = storefronts.get(storefrontFor(section))!;
    section.offers.forEach((offer, index) => entries.push(itemEntry(offer, section, shop.format, -index)));
  }
  const pass = hasAthenaProfile(build) ? seasonPass(build.season) : undefined;
  if (pass) storefronts.set(`BRSeason${pass.season}`, battlePassEntries(pass).map(({ entry }) => entry));
  return {
    refreshIntervalHrs: 24,
    dailyPurchaseHrs: 24,
    expiration: rotationEnd(now),
    storefronts: [...storefronts].map(([name, catalogEntries]) => ({ name, catalogEntries })),
  };
}

export function findOffer(offerId: string, build: BuildInfo, now = Date.now()): CatalogOffer | undefined {
  const shop = currentShop(build, now);
  for (const section of shop.sections) {
    const offer = section.offers.find((candidate) => candidate.offerId === offerId);
    if (offer) return { kind: "item", offerId, price: offer.price, grants: offer.grants, entry: itemEntry(offer, section, shop.format, 0) };
  }
  const pass = hasAthenaProfile(build) ? seasonPass(build.season) : undefined;
  if (!pass) return undefined;
  const match = battlePassEntries(pass).find(({ entry }) => entry.offerId === offerId);
  if (!match) return undefined;
  const cost = match.entry.prices[0]?.finalPrice as number;
  return { kind: "battlepass", offerId, price: cost, pass, product: match.product, entry: match.entry };
}
