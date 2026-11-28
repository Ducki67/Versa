import path from "path";
import { config } from "../config";
import type { BuildInfo } from "../core/build";
import { watchedJsonFile } from "./watchedFile";

export const NEWS_DIRECTORY = path.resolve(import.meta.dir, "../../public/News");
export const NEWS_IMAGES_DIRECTORY = path.join(NEWS_DIRECTORY, "images");
const NEWS_FILE = path.join(NEWS_DIRECTORY, "news.json");

export interface Message {
  title: string;
  body: string;
}

export interface NewsEntry extends Message {
  image: string;
  tileImage: string;
  adspace: string;
  hidden: boolean;
}

export interface EmergencyNotice extends Message {
  hidden: boolean;
  gamemodes: string[];
}

export interface NewsFile {
  loginMessage: Message;
  battleRoyale: NewsEntry[];
  creative: NewsEntry[];
  emergency: EmergencyNotice[];
  modeSelect: { battleRoyale: Message; creative: Message; saveTheWorld: Message };
}

const DEFAULTS: NewsFile = {
  loginMessage: { title: "{name}", body: "Welcome to {name}!" },
  battleRoyale: [],
  creative: [],
  emergency: [],
  modeSelect: {
    battleRoyale: { title: "PvP", body: "100 player PvP battle royale." },
    creative: { title: "Creative", body: "Build your own island." },
    saveTheWorld: { title: "Co-op PvE", body: "Save the World is not supported." },
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function message(value: unknown, fallback: Message): Message {
  if (!isRecord(value)) return fallback;
  return { title: text(value.title, fallback.title), body: text(value.body, fallback.body) };
}

function entries(value: unknown): NewsEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((entry) => ({
    title: text(entry.title),
    body: text(entry.body),
    image: text(entry.image),
    tileImage: text(entry.tileImage, text(entry.image)),
    adspace: text(entry.adspace),
    hidden: entry.hidden === true,
  }));
}

function notices(value: unknown): EmergencyNotice[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((entry) => ({
    title: text(entry.title),
    body: text(entry.body),
    hidden: entry.hidden === true,
    gamemodes: Array.isArray(entry.gamemodes) ? entry.gamemodes.filter((mode): mode is string => typeof mode === "string") : [],
  }));
}

function parse(raw: unknown): NewsFile {
  if (!isRecord(raw)) return DEFAULTS;
  const modes = isRecord(raw.modeSelect) ? raw.modeSelect : {};
  return {
    loginMessage: message(raw.loginMessage, DEFAULTS.loginMessage),
    battleRoyale: entries(raw.battleRoyale),
    creative: entries(raw.creative),
    emergency: notices(raw.emergency),
    modeSelect: {
      battleRoyale: message(modes.battleRoyale, DEFAULTS.modeSelect.battleRoyale),
      creative: message(modes.creative, DEFAULTS.modeSelect.creative),
      saveTheWorld: message(modes.saveTheWorld, DEFAULTS.modeSelect.saveTheWorld),
    },
  };
}

export const loadNews = watchedJsonFile(NEWS_FILE, {
  parse,
  fallback: DEFAULTS,
  describe: (news) => `${news.battleRoyale.length} Battle Royale, ${news.creative.length} Creative, ${news.emergency.filter((notice) => !notice.hidden).length} emergency`,
});

export interface Placeholders {
  build: BuildInfo;
  imageBase: string;
}

export function fill(value: string, { build }: Placeholders): string {
  return value.replaceAll("{name}", config.name).replaceAll("{version}", build.version).replaceAll("{season}", String(build.season));
}

export function imageUrl(value: string, { imageBase }: Placeholders): string {
  if (!value || /^https?:\/\//i.test(value)) return value;
  return `${imageBase}/${value.replace(/^\/+/, "").replace(/^images\//, "")}`;
}
