import path from "path";
import { hasAthenaProfile, type BuildInfo } from "../core/build";
import { sha256 } from "../core/ids";
import { watchedJsonFile } from "../content/watchedFile";
import { SHOP_POOL, type ShopEntry } from "./pool";

export type ShopFormat = 1 | 2 | 3;

export interface ShopOffer {
  offerId: string;
  grants: string[];
  price: number;
  regularPrice: number;
  tileSize: string;
  row: number;
  displayAssetPath: string;
  newDisplayAssetPath: string;
}

export interface ShopSection {
  id: string;
  name: string;
  category: string;
  offers: ShopOffer[];
}

export interface ShopLayout {
  format: ShopFormat;
  source: "file" | "rotation";
  sections: ShopSection[];
}

export const SHOP_DIRECTORY = path.resolve(import.meta.dir, "../../public/ItemShop");
const DAY_MS = 86_400_000;
const FEATURED_COUNT = 2;
const DAILY_COUNT = 6;
const TEMPLATE_ID = /^[A-Za-z]+:[\w.-]+$/;
const SECTION_ID = /^[A-Za-z0-9_-]+$/;

const DEFAULT_TILE: Record<ShopFormat, { featured: string; daily: string }> = {
  1: { featured: "Normal", daily: "Small" },
  2: { featured: "Normal", daily: "Small" },
  3: { featured: "Size_1_x_2", daily: "Size_1_x_1" },
};

export function shopFormat(build: BuildInfo): ShopFormat {
  const version = build.major * 100 + build.minor;
  if (version < 1440) return 1;
  if (version < 2300) return 2;
  return 3;
}

export function offerIdFor(grants: string[]): string {
  return `v2:/${sha256(`versa:${grants.join("+")}`)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function wholeNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : fallback;
}

function parseOffer(value: unknown, defaultTile: string): ShopOffer | undefined {
  if (!isRecord(value) || value.hidden === true) return undefined;
  const items = Array.isArray(value.items) ? value.items : [value.items];
  const grants = [...new Set(items.filter((item): item is string => typeof item === "string" && TEMPLATE_ID.test(item.trim())).map((item) => item.trim()))];
  const price = wholeNumber(value.price, -1);
  if (grants.length === 0 || price < 0) return undefined;
  return {
    offerId: offerIdFor(grants),
    grants,
    price,
    regularPrice: Math.max(price, wholeNumber(value.regularPrice, price)),
    tileSize: text(value.tileSize) || defaultTile,
    row: Math.max(1, wholeNumber(value.row, 1)),
    displayAssetPath: text(value.displayAssetPath),
    newDisplayAssetPath: text(value.newDisplayAssetPath),
  };
}

function parseOffers(value: unknown, defaultTile: string): ShopOffer[] {
  if (!Array.isArray(value)) return [];
  return value.map((offer) => parseOffer(offer, defaultTile)).filter((offer): offer is ShopOffer => offer !== undefined);
}

function section(id: string, name: string, category: string, offers: ShopOffer[]): ShopSection {
  return { id, name, category, offers };
}

function parseV1(raw: unknown): ShopSection[] {
  if (!isRecord(raw)) return [];
  return [
    section("Featured", "Featured", "", parseOffers(raw.featured, DEFAULT_TILE[1].featured)),
    section("Daily", "Daily", "", parseOffers(raw.daily, DEFAULT_TILE[1].daily)),
  ];
}

function parseSections(format: 2 | 3) {
  return (raw: unknown): ShopSection[] => {
    if (!isRecord(raw) || !Array.isArray(raw.sections)) return [];
    const used = new Set<string>();
    return raw.sections.filter(isRecord).flatMap((value, index) => {
      if (value.hidden === true) return [];
      const requested = text(value.id);
      const id = SECTION_ID.test(requested) && !used.has(requested) ? requested : `Section${index + 1}`;
      used.add(id);
      const tile = index === 0 ? DEFAULT_TILE[format].featured : DEFAULT_TILE[format].daily;
      return [section(id, text(value.name) || id, format === 3 ? text(value.category) : "", parseOffers(value.offers, tile))];
    });
  };
}

function withoutDuplicates(sections: ShopSection[]): ShopSection[] {
  const seen = new Set<string>();
  return sections
    .map((value) => ({
      ...value,
      offers: value.offers.filter((offer) => {
        if (seen.has(offer.offerId)) return false;
        seen.add(offer.offerId);
        return true;
      }),
    }))
    .filter((value) => value.offers.length > 0);
}

function count(sections: ShopSection[]): string {
  return `${sections.length} sections, ${sections.reduce((total, value) => total + value.offers.length, 0)} offers`;
}

function shopFile(file: string, parse: (raw: unknown) => ShopSection[]) {
  return watchedJsonFile(path.join(SHOP_DIRECTORY, file), {
    parse: (raw) => withoutDuplicates(parse(raw)),
    fallback: [],
    describe: count,
  });
}

const SHOP_FILES: Record<ShopFormat, () => ShopSection[]> = {
  1: shopFile("shop_v1.json", parseV1),
  2: shopFile("shop_v2.json", parseSections(2)),
  3: shopFile("shop_v3.json", parseSections(3)),
};

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(pool: T[], amount: number, random: () => number): T[] {
  const copy = [...pool];
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap]!, copy[index]!];
  }
  return copy.slice(0, amount);
}

function rotationOffer(entry: ShopEntry, tileSize: string): ShopOffer {
  const grants = [entry.templateId, ...(entry.bundle ?? [])];
  return { offerId: offerIdFor(grants), grants, price: entry.price, regularPrice: entry.price, tileSize, row: 1, displayAssetPath: "", newDisplayAssetPath: "" };
}

function rotation(build: BuildInfo, format: ShopFormat, now: number): ShopSection[] {
  const random = seededRandom(Math.floor(now / DAY_MS));
  const pool = SHOP_POOL.filter((entry) => entry.season <= build.season);
  const featured = pick(pool.filter((entry) => entry.featured), FEATURED_COUNT, random);
  const daily = pick(pool.filter((entry) => !featured.includes(entry)), DAILY_COUNT, random);
  const tiles = DEFAULT_TILE[format];
  return withoutDuplicates([
    section("Featured", "Featured", "", featured.map((entry) => rotationOffer(entry, tiles.featured))),
    section("Daily", "Daily", "", daily.map((entry) => rotationOffer(entry, tiles.daily))),
  ]);
}

export function rotationEnd(now = Date.now()): string {
  return new Date((Math.floor(now / DAY_MS) + 1) * DAY_MS).toISOString();
}

export function currentShop(build: BuildInfo, now = Date.now()): ShopLayout {
  const format = shopFormat(build);
  if (!hasAthenaProfile(build)) return { format, source: "rotation", sections: [] };
  const fromFile = SHOP_FILES[format]();
  if (fromFile.length > 0) return { format, source: "file", sections: fromFile };
  return { format, source: "rotation", sections: rotation(build, format, now) };
}
