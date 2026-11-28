import fs from "fs";
import path from "path";
import { Hono } from "hono";
import { config } from "../config";
import { reachableHost, urlHost } from "../core/address";
import type { BuildInfo } from "../core/build";
import { errors } from "../core/errors";
import { fill, imageUrl, loadNews, NEWS_IMAGES_DIRECTORY, type Message, type NewsEntry, type Placeholders } from "../content/news";
import { currentShop, type ShopSection } from "../shop/layout";

const app = new Hono();

const MODIFIED = "2020-01-01T00:00:00.000Z";
const IMAGE_ROUTE = "/versa/news/images";
const IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

function page<T extends Record<string, unknown>>(title: string, content: T) {
  return { _title: title, _noIndex: false, _activeDate: MODIFIED, lastModified: MODIFIED, _locale: "en", ...content };
}

function backgroundStage(build: BuildInfo): string {
  if (build.season === 9) return "default";
  if (build.season === 10) return "seasonx";
  return build.season >= 21 ? `season${build.season}00` : `season${build.season}`;
}

function textOf(value: Message, context: Placeholders): Message {
  return { title: fill(value.title, context), body: fill(value.body, context) };
}

function simpleMessage(value: Message, context: Placeholders, entry?: NewsEntry) {
  return {
    _type: "CommonUI Simple Message Base",
    image: entry ? imageUrl(entry.image, context) : "",
    hidden: false,
    messagetype: "normal",
    adspace: entry ? fill(entry.adspace, context) : "",
    spotlight: false,
    ...textOf(value, context),
  };
}

function overrideable(value: Message, context: Placeholders) {
  return { _type: "CommonUI Simple Message", message: simpleMessage(value, context) };
}

function motd(entry: NewsEntry, index: number, prefix: string, context: Placeholders) {
  const { title, body } = textOf(entry, context);
  return {
    entryType: "Text",
    image: imageUrl(entry.image, context),
    tileImage: imageUrl(entry.tileImage, context),
    hidden: false,
    videoMute: false,
    tabTitleOverride: title,
    _type: "CommonUI Simple Message MOTD",
    title,
    body,
    videoLoop: false,
    videoStreamingEnabled: false,
    sortingPriority: 100 - index,
    id: `versa-${prefix}-${index}`,
    videoAutoplay: false,
    videoFullscreen: false,
    spotlight: false,
  };
}

function newsPage(title: string, entries: NewsEntry[], fallback: Message, context: Placeholders) {
  const messages = entries.map((entry) => simpleMessage(entry, context, entry));
  return page(title, {
    header: "",
    style: "None",
    alwaysShow: false,
    news: { _type: "Battle Royale News", message: messages[0] ?? simpleMessage(fallback, context), messages, motds: [], platform_messages: [], region_messages: [] },
  });
}

function motdPage(title: string, entries: NewsEntry[], prefix: string, context: Placeholders) {
  return page(title, { news: { motds: entries.map((entry, index) => motd(entry, index, prefix, context)) } });
}

function subgameInfo(subgame: string, title: string, color: string, message: Message, context: Placeholders) {
  return { image: "", color, _type: "Subgame Info", description: fill(message.body, context), subgame, standardMessageLine2: "", title, standardMessageLine1: "" };
}

function shopSection(section: ShopSection, index: number) {
  return {
    _type: "ShopSection",
    sectionId: section.id,
    sectionDisplayName: section.name,
    landingPriority: 100 - index,
    bSortOffersByOwnership: false,
    bShowIneligibleOffersIfGiftable: false,
    bShowIneligibleOffers: true,
    bShowTimer: true,
    bEnableToastNotification: index === 0,
    bHidden: false,
    background: { _type: "DynamicBackground", stage: "default", key: "vault" },
  };
}

function stackRank(value: number) {
  return [{ _type: "MP Item Shop - Stack Rank", stackRankValue: value, productTag: "Product_BR", startDate: MODIFIED }];
}

function mpItemShopSection(section: ShopSection, index: number) {
  const rows = [...new Set(section.offers.map((offer) => offer.row))].sort((left, right) => left - right);
  return {
    _type: "MP Item Shop - Section",
    sectionID: section.id,
    displayName: section.name,
    ...(section.category && { category: section.category }),
    metadata: {
      _type: "MP Item Shop - Section Metadata",
      showIneligibleOffers: "Always",
      background: { _type: "MP Item Shop - Background" },
      stackRanks: stackRank(100 - index),
      offerGroups: rows.map((row, rowIndex) => ({
        _type: "MP Item Shop - Row",
        offerGroupId: String(row),
        displayType: "tileGrid",
        bUseWidePreview: false,
        metadata: { _type: "MP Item Shop - Offer Group Metadata" },
        stackRanks: stackRank(100 - rowIndex),
      })),
    },
  };
}

app.get(`${IMAGE_ROUTE}/:file`, (c) => {
  const file = c.req.param("file");
  const type = IMAGE_TYPES[path.extname(file).toLowerCase()];
  if (!type || !/^[\w.-]+$/.test(file)) throw errors.notFound();
  const filePath = path.join(NEWS_IMAGES_DIRECTORY, file);
  if (!fs.existsSync(filePath)) throw errors.notFound();
  return c.body(new Uint8Array(fs.readFileSync(filePath)), 200, { "Content-Type": type, "Cache-Control": "public, max-age=300" });
});

app.get("/content/api/pages/fortnite-game", (c) => {
  const build = c.get("build");
  const context: Placeholders = { build, imageBase: `http://${urlHost(reachableHost(c))}:${config.port}${IMAGE_ROUTE}` };
  const news = loadNews();
  const battleRoyale = news.battleRoyale.filter((entry) => !entry.hidden);
  const creative = news.creative.filter((entry) => !entry.hidden);
  const emergency = news.emergency.filter((notice) => !notice.hidden);
  const modes = news.modeSelect;
  const lobbyMessage = battleRoyale[0] ?? { ...news.loginMessage, image: "", tileImage: "", adspace: "", hidden: false };
  const stage = backgroundStage(build);
  const shop = currentShop(build);

  return c.json({
    _title: "Fortnite Game",
    _activeDate: MODIFIED,
    lastModified: MODIFIED,
    _locale: "en",
    loginmessage: page("LoginMessage", {
      loginmessage: overrideable(news.loginMessage, context),
    }),
    battleroyalenews: newsPage("battleroyalenews", battleRoyale, news.loginMessage, context),
    battleroyalenewsv2: motdPage("battleroyalenewsv2", battleRoyale, "br", context),
    creativenews: newsPage("creativenews", creative, modes.creative, context),
    creativenewsv2: motdPage("creativenewsv2", creative, "creative", context),
    savetheworldnews: newsPage("savetheworldnews", [], modes.saveTheWorld, context),
    survivalmessage: page("survivalmessage", { overrideablemessage: overrideable(modes.saveTheWorld, context) }),
    athenamessage: page("athenamessage", { overrideablemessage: overrideable(lobbyMessage, context) }),
    subgameselectdata: page("subgameselectdata", {
      battleRoyale: overrideable(modes.battleRoyale, context),
      creative: overrideable(modes.creative, context),
      saveTheWorld: overrideable(modes.saveTheWorld, context),
      saveTheWorldUnowned: overrideable(modes.saveTheWorld, context),
    }),
    subgameinfo: page("SubgameInfo", {
      battleroyale: subgameInfo("battleroyale", "Battle Royale", "1164c1", modes.battleRoyale, context),
      savetheworld: subgameInfo("savetheworld", "Save The World", "7615E9FF", modes.saveTheWorld, context),
      creative: subgameInfo("creative", "Creative", "13BDA1FF", modes.creative, context),
    }),
    emergencynotice: page("emergencynotice", {
      alwaysShow: emergency.length > 0,
      news: {
        _type: "Battle Royale News",
        messages: emergency.map((notice) => ({ ...simpleMessage(notice, context), spotlight: true })),
        platform_messages: [],
      },
    }),
    emergencynoticev2: page("emergencynoticev2", {
      emergencynotices: {
        _type: "Emergency Notices",
        emergencynotices: emergency.map((notice) => ({ gamemodes: notice.gamemodes, hidden: false, _type: "CommonUI Emergency Notice Base", ...textOf(notice, context) })),
      },
    }),
    dynamicbackgrounds: page("dynamicbackgrounds", {
      backgrounds: {
        _type: "DynamicBackgroundList",
        backgrounds: [
          { stage, _type: "DynamicBackground", key: "lobby" },
          { stage, _type: "DynamicBackground", key: "vault" },
        ],
      },
    }),
    lobby: page("lobby", { stage, backgroundimage: "" }),
    playlistinformation: page("playlistinformation", {
      frontend_matchmaking_header_style: "None",
      frontend_matchmaking_header_text: "",
      playlist_info: { _type: "Playlist Information", playlists: [] },
      is_tile_hidden: false,
      show_ad_violator: false,
    }),
    shopSections: page("shop-sections", {
      sectionList: { _type: "ShopSectionList", sections: shop.sections.map(shopSection) },
    }),
    ...(shop.format === 3 && { mpItemShop: page("mp-item-shop", { shopData: { _type: "MP Item Shop - Data Root", sections: shop.sections.map(mpItemShopSection) } }) }),
    tournamentinformation: page("tournamentinformation", {
      tournament_info: { _type: "Tournaments Info", tournaments: [] },
    }),
  });
});

app.get("/content/api/pages/*", (c) => c.json(page("Fortnite", {})));

export default app;
