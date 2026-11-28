import { Hono, type Context } from "hono";
import { engineSections, gameSections, xmppEndpoint } from "../hotfix/sections";
import { reachableHost } from "../core/address";
import fs from "fs";
import path from "path";
import { atLeast } from "../core/build";
import { errors } from "../core/errors";
import { sha1, sha256 } from "../core/ids";
import { requireAccountAccess } from "../middleware/auth";
import { store } from "../storage/store";
import { logger } from "../utils/logger";

const app = new Hono();

const SYSTEM_DIRECTORY = path.resolve(import.meta.dir, "../../data/cloudstorage");
const ENCRYPTION_OFF = "\n[WindowsClient]\nnet.AllowEncryption=0\n";

function fileEntry(filename: string, content: Buffer, uploaded: string, doNotCache: boolean) {
  return {
    uniqueFilename: filename,
    filename,
    hash: sha1(content),
    hash256: sha256(content),
    length: content.length,
    contentType: "application/octet-stream",
    uploaded,
    storageType: "S3",
    storageIds: {},
    doNotCache,
  };
}

function systemFiles(): string[] {
  if (!fs.existsSync(SYSTEM_DIRECTORY)) return [];
  return fs.readdirSync(SYSTEM_DIRECTORY).filter((file) => file.toLowerCase().endsWith(".ini"));
}

function systemFile(c: Context, file: string): Buffer {
  const build = c.get("build");
  let content = fs.readFileSync(path.join(SYSTEM_DIRECTORY, file), "utf8");
  const name = file.toLowerCase();
  if (name === "defaultengine.ini") content += `\r\n${engineSections(build, reachableHost(c))}`;
  if (name === "defaultgame.ini") content += `\r\n${gameSections(build)}`;
  if (atLeast(build, 23)) content += ENCRYPTION_OFF;
  return Buffer.from(content, "utf8");
}

app.get("/fortnite/api/cloudstorage/system", (c) => {
  return c.json(systemFiles().map((file) => {
    const filePath = path.join(SYSTEM_DIRECTORY, file);
    return fileEntry(file, systemFile(c, file), fs.statSync(filePath).mtime.toISOString(), true);
  }));
});

app.get("/fortnite/api/cloudstorage/system/config", (c) => c.json({ lastUpdated: new Date().toISOString(), disableV2: true, isAuthenticated: true, enumerateFilesPath: "/api/cloudstorage/system", enableMigration: false, enableWrites: false, epicAppName: "Live", transports: {} }));

app.get("/fortnite/api/cloudstorage/system/:file", (c) => {
  const file = c.req.param("file");
  if (!systemFiles().includes(file)) throw errors.notFound();
  if (file.toLowerCase() === "defaultengine.ini") logger.xmpp("Sent XMPP address", `${xmppEndpoint(c.get("build"), reachableHost(c))} to ${c.get("build").version}`);
  return c.body(new Uint8Array(systemFile(c, file)), 200, { "Content-Type": "application/octet-stream" });
});

app.get("/fortnite/api/cloudstorage/user/:accountId", (c) => {
  const accountId = c.req.param("accountId");
  const denied = requireAccountAccess(c, accountId);
  if (denied) return denied;
  return c.json(store.listUserFiles(accountId).map((file) => fileEntry(file.filename, file.content, file.uploaded, false)));
});

app.get("/fortnite/api/cloudstorage/user/:accountId/:file", (c) => {
  const accountId = c.req.param("accountId");
  const denied = requireAccountAccess(c, accountId);
  if (denied) return denied;
  const stored = store.getUserFile(accountId, c.req.param("file"));
  if (!stored) return c.body(null, 204);
  return c.body(new Uint8Array(stored.content), 200, { "Content-Type": "application/octet-stream" });
});

app.put("/fortnite/api/cloudstorage/user/:accountId/:file", async (c) => {
  const accountId = c.req.param("accountId");
  const denied = requireAccountAccess(c, accountId);
  if (denied) return denied;
  store.saveUserFile(accountId, c.req.param("file"), Buffer.from(await c.req.arrayBuffer()));
  return c.body(null, 204);
});

app.delete("/fortnite/api/cloudstorage/user/:accountId/:file", (c) => {
  const accountId = c.req.param("accountId");
  const denied = requireAccountAccess(c, accountId);
  if (denied) return denied;
  store.deleteUserFile(accountId, c.req.param("file"));
  return c.body(null, 204);
});

export default app;
