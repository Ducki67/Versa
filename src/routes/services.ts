import { Hono } from "hono";
import { config } from "../config";
import { nowIso } from "../core/ids";

const app = new Hono();

const LAUNCHER_INFO = { appName: "Fortnite", catalogItemId: "4fe75bbc5a674f4f9b356b5c90567da5", namespace: "fn" };

function serviceStatus() {
  return {
    serviceInstanceId: "fortnite",
    status: "UP",
    message: `${config.name} is online`,
    maintenanceUri: null,
    overrideCatalogIds: ["a7f138b2e51945ffbfdacc1af0541053"],
    allowedActions: ["PLAY", "DOWNLOAD"],
    banned: false,
    launcherInfoDTO: LAUNCHER_INFO,
  };
}

const VBUCKS_PACKS: Record<string, { price: number; title: string }> = {
  "offer://MtxPack1000": { price: 799, title: "1,000 V-Bucks" },
  "offer://MtxPack2800": { price: 1999, title: "2,800 V-Bucks" },
  "offer://MtxPack5000": { price: 3199, title: "5,000 V-Bucks" },
  "offer://MtxPack13500": { price: 7999, title: "13,500 V-Bucks" },
};

app.get("/lightswitch/api/service/Fortnite/status", (c) => c.json(serviceStatus()));
app.get("/lightswitch/api/service/bulk/status", (c) => c.json([serviceStatus()]));

app.get("/waitingroom/api/waitingroom", (c) => c.body(null, 204));
app.post("/datarouter/api/v1/public/data", (c) => c.body(null, 204));
app.post("/datarouter/api/v1/public/data/clients", (c) => c.body(null, 204));

app.get("/eulatracking/api/shared/agreements/fn", (c) => c.body(null, 204));
app.get("/eulatracking/api/public/agreements/fn/account/:accountId", (c) => c.body(null, 204));
app.post("/eulatracking/api/public/agreements/fn/version/:version/account/:accountId/accept", (c) => c.body(null, 204));

app.get("/account/api/epicdomains/ssodomains", (c) => c.json(["unrealengine.com", "unrealtournament.com", "fortnite.com", "epicgames.com"]));

app.get("/sdk/v1/*", (c) => c.json({ client: { "RateLimiter.InventoryClient": { MessageCount: 100, TimeIntervalInSeconds: 60 } }, services: {}, watermark: -1 }));
app.get("/hotconfigs/v2/*", (c) => c.json({}));

app.get("/region", (c) => c.json({ continent: { code: "NA", geoname_id: 6255149, names: { en: "North America" } }, country: { geoname_id: 6252001, is_in_european_union: false, iso_code: "US", names: { en: "United States" } }, subdivisions: [] }));

app.get("/presence/api/v1/_/:accountId/settings/subscriptions", (c) => c.json([]));
app.get("/presence/api/v1/_/:accountId/last-online", (c) => c.json({}));
app.get("/socialban/api/public/v1/:accountId", (c) => c.json({ bans: [], warnings: [] }));
app.get("/content-controls/:accountId", (c) => c.body(null, 204));
app.get("/content-controls/:accountId/rules/namespaces/fn", (c) => c.json({}));

app.post("/api/v1/user/setting", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { accountId?: unknown };
  const accountId = typeof body.accountId === "string" ? body.accountId : "";
  return c.json([
    { accountId, key: "avatar", value: "cid_001_athena_commando_f_default" },
    { accountId, key: "avatarBackground", value: "[\"#B4F2FE\",\"#00ACF2\",\"#005679\"]" },
    { accountId, key: "appInstalled", value: "init" },
  ]);
});

app.get("/v1/epic-settings/public/users/:accountId/values", (c) => c.json({ response: { settings: [] }, meta: { requestId: "", timestamp: nowIso() } }));

app.get("/catalog/api/shared/bulk/offers", (c) => {
  const requested = c.req.queries("id") ?? Object.keys(VBUCKS_PACKS);
  const offers: Record<string, unknown> = {};
  for (const id of requested) {
    const pack = VBUCKS_PACKS[id];
    if (!pack) continue;
    offers[id] = { id, title: pack.title, description: pack.title, longDescription: pack.title, keyImages: [], currencyCode: "USD", currentPrice: pack.price, price: pack.price, basePrice: pack.price, basePriceCurrencyCode: "USD", creationDate: "2018-01-01T00:00:00.000Z" };
  }
  return c.json(offers);
});

export default app;
