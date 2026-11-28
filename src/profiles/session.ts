import { store, type ProfileDocument, type ProfileItem } from "../storage/store";
import { newGuid, nowIso } from "../core/ids";
import { invalidateProfileJson } from "../storage/documents";

export type ProfileChange =
  | { changeType: "fullProfileUpdate"; profile: ProfileDocument }
  | { changeType: "itemAdded"; itemId: string; item: ProfileItem }
  | { changeType: "itemRemoved"; itemId: string }
  | { changeType: "itemQuantityChanged"; itemId: string; quantity: number }
  | { changeType: "itemAttrChanged"; itemId: string; attributeName: string; attributeValue: unknown }
  | { changeType: "statModified"; name: string; value: unknown };

export interface ProfileUpdate {
  profileRevision: number;
  profileId: string;
  profileChangesBaseRevision: number;
  profileChanges: ProfileChange[];
  profileCommandRevision: number;
}

export class ProfileSession {
  readonly baseRevision: number;
  private readonly changeLog: ProfileChange[] = [];
  private index: Map<string, string> | undefined;

  constructor(readonly doc: ProfileDocument) {
    this.baseRevision = doc.rvn;
  }

  get profileId(): string {
    return this.doc.profileId;
  }

  get accountId(): string {
    return this.doc.accountId;
  }

  get items(): Record<string, ProfileItem> {
    return this.doc.items;
  }

  get stats(): Record<string, unknown> {
    return this.doc.stats.attributes;
  }

  get changes(): readonly ProfileChange[] {
    return this.changeLog;
  }

  get dirty(): boolean {
    return this.changeLog.length > 0;
  }

  item(itemId: string): ProfileItem | undefined {
    return this.doc.items[itemId];
  }

  findByTemplate(templateId: string): [string, ProfileItem] | undefined {
    const direct = this.doc.items[templateId];
    if (direct?.templateId === templateId) return [templateId, direct];
    const itemId = this.templateIndex().get(templateId.toLowerCase());
    const item = itemId === undefined ? undefined : this.doc.items[itemId];
    return item && itemId !== undefined ? [itemId, item] : undefined;
  }

  private templateIndex(): Map<string, string> {
    if (this.index) return this.index;
    this.index = new Map();
    for (const [itemId, item] of Object.entries(this.doc.items)) {
      const key = item.templateId.toLowerCase();
      if (!this.index.has(key)) this.index.set(key, itemId);
    }
    return this.index;
  }

  owns(templateId: string): boolean {
    return this.findByTemplate(templateId) !== undefined;
  }

  stat<T>(name: string, fallback: T): T {
    const value = this.doc.stats.attributes[name];
    return value === undefined ? fallback : (value as T);
  }

  addItem(templateId: string, attributes: Record<string, unknown> = {}, quantity = 1, itemId = newGuid()): string {
    const item: ProfileItem = { templateId, attributes, quantity };
    this.doc.items[itemId] = item;
    this.index?.set(templateId.toLowerCase(), itemId);
    this.record({ changeType: "itemAdded", itemId, item });
    return itemId;
  }

  removeItem(itemId: string) {
    const item = this.doc.items[itemId];
    if (!item) return;
    delete this.doc.items[itemId];
    if (this.index?.get(item.templateId.toLowerCase()) === itemId) this.index = undefined;
    this.record({ changeType: "itemRemoved", itemId });
  }

  setQuantity(itemId: string, quantity: number) {
    const item = this.doc.items[itemId];
    if (!item) return;
    item.quantity = quantity;
    this.record({ changeType: "itemQuantityChanged", itemId, quantity });
  }

  setItemAttribute(itemId: string, attributeName: string, attributeValue: unknown) {
    const item = this.doc.items[itemId];
    if (!item) return;
    item.attributes[attributeName] = attributeValue;
    this.replaceOrPush(
      (change) => change.changeType === "itemAttrChanged" && change.itemId === itemId && change.attributeName === attributeName,
      { changeType: "itemAttrChanged", itemId, attributeName, attributeValue },
    );
  }

  setStat(name: string, value: unknown) {
    this.doc.stats.attributes[name] = value;
    this.replaceOrPush((change) => change.changeType === "statModified" && change.name === name, { changeType: "statModified", name, value });
  }

  commit() {
    if (!this.dirty) return;
    this.doc.rvn += 1;
    this.doc.commandRevision += 1;
    this.doc.updated = nowIso();
    store.saveProfile(this.doc);
  }

  update(clientRevision: number): ProfileUpdate {
    const upToDate = clientRevision === this.baseRevision;
    return {
      profileRevision: this.doc.rvn,
      profileId: this.doc.profileId,
      profileChangesBaseRevision: this.baseRevision,
      profileChanges: upToDate ? [...this.changeLog] : [{ changeType: "fullProfileUpdate", profile: this.doc }],
      profileCommandRevision: this.doc.commandRevision,
    };
  }

  private record(change: ProfileChange) {
    invalidateProfileJson(this.doc);
    this.changeLog.push(change);
  }

  private replaceOrPush(match: (change: ProfileChange) => boolean, change: ProfileChange) {
    invalidateProfileJson(this.doc);
    const index = this.changeLog.findIndex(match);
    if (index === -1) this.changeLog.push(change);
    else this.changeLog[index] = change;
  }
}
