import { config } from "../config";
import type { BuildInfo } from "../core/build";
import { errors } from "../core/errors";
import { nowIso } from "../core/ids";
import { FULL_LOCKER } from "../data/full-locker";
import { store, type ProfileDocument } from "../storage/store";
import { cosmeticItem, LOCKER_ITEM_ID, LOCKER_TEMPLATE_ID, lockerItem, STARTER_COSMETICS } from "./locker";
import { seasonProgress, seasonStats } from "./progress";
import { ProfileSession } from "./session";
import { createProfile, DEFAULT_BANNER_COLOR, DEFAULT_BANNER_ICON, KNOWN_PROFILES, missingDefaults } from "./templates";

function fillMissingStats(doc: ProfileDocument, build: BuildInfo): boolean {
  let changed = false;
  for (const [name, value] of Object.entries(missingDefaults(doc.profileId, build))) {
    if (doc.stats.attributes[name] === undefined) {
      doc.stats.attributes[name] = value;
      changed = true;
    }
  }
  return changed;
}

function fillAthenaItems(doc: ProfileDocument): boolean {
  let changed = false;
  const owned = new Set(Object.values(doc.items).map((item) => item.templateId.toLowerCase()));
  const wanted = config.fullLocker ? FULL_LOCKER : STARTER_COSMETICS.map((templateId) => ({ templateId, variants: [] }));
  for (const entry of wanted) {
    if (owned.has(entry.templateId.toLowerCase())) continue;
    doc.items[entry.templateId] = cosmeticItem(entry.templateId, entry.variants);
    changed = true;
  }
  if (doc.items[LOCKER_ITEM_ID]?.templateId !== LOCKER_TEMPLATE_ID) {
    doc.items[LOCKER_ITEM_ID] = lockerItem(DEFAULT_BANNER_ICON, DEFAULT_BANNER_COLOR);
    changed = true;
  }
  return changed;
}

function syncSeason(doc: ProfileDocument, build: BuildInfo): boolean {
  let changed = false;
  for (const [name, value] of Object.entries(seasonStats(seasonProgress(doc.accountId, build.season), build.season))) {
    if (doc.stats.attributes[name] !== value) {
      doc.stats.attributes[name] = value;
      changed = true;
    }
  }
  return changed;
}

const normalizedFor = new WeakMap<ProfileDocument, string>();

function normalizeKey(build: BuildInfo): string {
  return `${build.version}|${build.season}|${config.fullLocker}`;
}

function normalize(doc: ProfileDocument, build: BuildInfo): boolean {
  const key = normalizeKey(build);
  if (normalizedFor.get(doc) === key) return false;
  normalizedFor.set(doc, key);
  let changed = fillMissingStats(doc, build);
  if (doc.profileId === "athena") {
    if (fillAthenaItems(doc)) changed = true;
    if (syncSeason(doc, build)) changed = true;
  }
  return changed;
}

export function isKnownProfile(profileId: string): boolean {
  return KNOWN_PROFILES.has(profileId);
}

export function openProfile(accountId: string, profileId: string, build: BuildInfo): ProfileSession {
  if (!isKnownProfile(profileId)) throw errors.unknownProfile(profileId);
  let doc = store.getProfile(accountId, profileId);
  if (!doc) {
    doc = createProfile(accountId, profileId, build);
    normalize(doc, build);
    store.saveProfile(doc);
  } else if (normalize(doc, build)) {
    doc.rvn += 1;
    doc.updated = nowIso();
    store.saveProfile(doc);
  }
  return new ProfileSession(doc);
}
