import { Hono, type Context } from "hono";
import { errors } from "../core/errors";
import { requireAccountAccess } from "../middleware/auth";
import { CommandContext, responseJson, type Command } from "../mcp/context";
import { lockerCommands } from "../mcp/commands/locker";
import { profileCommands } from "../mcp/commands/profile";
import { storeCommands } from "../mcp/commands/store";
import { store } from "../storage/store";
import { logger } from "../utils/logger";

const app = new Hono();

const clientCommands: Record<string, Command> = { ...profileCommands, ...lockerCommands, ...storeCommands };
const readOnlyCommands = new Set(["QueryProfile", "QueryPublicProfile"]);
const warnedCommands = new Set<string>();

async function readBody(c: Context): Promise<Record<string, unknown>> {
  const body = await c.req.json().catch(() => ({}));
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

function revisionOf(c: Context): number {
  const revision = Number.parseInt(c.req.query("rvn") ?? "", 10);
  return Number.isFinite(revision) ? revision : -1;
}

function resolveCommand(name: string, allowed?: Set<string>): Command {
  if (allowed && !allowed.has(name)) throw errors.invalidCommand(name);
  const command = clientCommands[name];
  if (command) return command;
  if (!warnedCommands.has(name)) {
    warnedCommands.add(name);
    logger.warn("Unhandled MCP command", name);
  }
  return profileCommands.QueryProfile!;
}

async function run(c: Context, accountId: string, allowed?: Set<string>) {
  const command = resolveCommand(c.req.param("command") ?? "", allowed);
  const context = new CommandContext(accountId, c.req.query("profileId") || "athena", c.get("build"), await readBody(c));
  command(context);
  return c.body(responseJson(context.respond(revisionOf(c))), 200, { "Content-Type": "application/json" });
}

app.post("/fortnite/api/game/v2/profile/:accountId/client/:command", async (c) => {
  const accountId = c.req.param("accountId");
  const denied = requireAccountAccess(c, accountId);
  if (denied) return denied;
  return run(c, accountId);
});

app.post("/fortnite/api/game/v2/profile/:accountId/dedicated_server/:command", async (c) => {
  const accountId = c.req.param("accountId");
  if (!store.getAccount(accountId)) throw errors.notFound();
  return run(c, accountId, readOnlyCommands);
});

app.post("/fortnite/api/game/v2/profile/:accountId/public/:command", async (c) => {
  const accountId = c.req.param("accountId");
  if (!store.getAccount(accountId)) throw errors.notFound();
  return run(c, accountId, readOnlyCommands);
});

export default app;
