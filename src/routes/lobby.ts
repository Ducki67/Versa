import { Hono } from "hono";

const app = new Hono();

app.get("/fortnite/api/version", (c) => {
  const build = c.get("build");
  return c.json({ app: "fortnite", serverDate: new Date().toISOString(), overridePropertiesVersion: "unknown", cln: String(build.changelist), build: "1", moduleName: "Fortnite-Core", buildDate: "2018-01-01T00:00:00.000Z", version: build.version, branch: `Release-${build.version}`, modules: {} });
});

app.get("/fortnite/api/versioncheck", (c) => c.json({ type: "NO_UPDATE" }));
app.get("/fortnite/api/versioncheck/:platform", (c) => c.json({ type: "NO_UPDATE" }));
app.get("/fortnite/api/v2/versioncheck/:platform", (c) => c.json({ type: "NO_UPDATE" }));

app.get("/fortnite/api/game/v2/enabled_features", (c) => c.json([]));
app.post("/fortnite/api/game/v2/tryPlayOnPlatform/account/:accountId", (c) => c.text("true"));
app.post("/fortnite/api/game/v2/grant_access/:accountId", (c) => c.body(null, 204));
app.get("/fortnite/api/game/v2/world/info", (c) => c.json({}));
app.get("/fortnite/api/game/v2/twitch/:accountId", (c) => c.json({}));
app.get("/fortnite/api/game/v2/friendcodes/:accountId/:type", (c) => c.json([]));
app.get("/fortnite/api/receipts/v1/account/:accountId/receipts", (c) => c.json([]));
app.post("/fortnite/api/game/v2/profileToken/verify/:accountId", (c) => c.body(null, 204));
app.get("/fortnite/api/game/v2/privacy/account/:accountId", (c) => c.json({ accountId: c.req.param("accountId"), optOutOfPublicLeaderboards: false }));
app.post("/fortnite/api/game/v2/privacy/account/:accountId", (c) => c.json({ accountId: c.req.param("accountId"), optOutOfPublicLeaderboards: false }));
app.get("/fortnite/api/game/v2/br-inventory/account/:accountId", (c) => c.json({ stash: { globalcash: 0 } }));

app.get("/fortnite/api/stats/accountId/:accountId/bulk/window/:window", (c) => c.json([]));
app.post("/fortnite/api/statsv2/query", (c) => c.json([]));
app.get("/statsproxy/api/statsv2/account/:accountId", (c) => c.json({ startTime: 0, endTime: 0, stats: {}, accountId: c.req.param("accountId") }));
app.get("/fortnite/api/statsv2/account/:accountId", (c) => c.json({ startTime: 0, endTime: 0, stats: {}, accountId: c.req.param("accountId") }));
app.get("/fortnite/api/game/v2/leaderboards/cohort/:accountId", (c) => c.json({ accountId: c.req.param("accountId"), cohortAccounts: [], expiresAt: "9999-12-31T00:00:00.000Z", playlist: c.req.query("playlist") ?? "" }));

app.get("/api/v1/events/Fortnite/download/:accountId", (c) => c.json({
  player: { gameId: "Fortnite", accountId: c.req.param("accountId"), tokens: [], teams: {}, pendingPayouts: [], pendingPenalties: {}, persistentScores: {}, groupIdentity: {} },
  events: [],
  templates: [],
  scores: [],
}));
app.get("/api/v1/events/Fortnite/:eventId/history/:accountId", (c) => c.json([]));

export default app;
