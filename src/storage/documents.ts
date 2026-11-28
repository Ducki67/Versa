import type { ProfileDocument } from "./store";

interface CachedJson {
  stamp: string;
  json: string;
}

const cache = new WeakMap<ProfileDocument, CachedJson>();

function stampOf(doc: ProfileDocument): string {
  return `${doc.rvn}:${doc.commandRevision}:${doc.updated}`;
}

export function invalidateProfileJson(doc: ProfileDocument) {
  cache.delete(doc);
}

export function profileJson(doc: ProfileDocument): string {
  const stamp = stampOf(doc);
  const cached = cache.get(doc);
  if (cached?.stamp === stamp) return cached.json;
  const json = JSON.stringify(doc);
  cache.set(doc, { stamp, json });
  return json;
}
