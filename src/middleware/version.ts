import { Context, Next } from "hono";
import { resolveVersion } from "../core/version";

export async function versionCheck(c: Context, next: Next) {
  const userAgent = c.req.header("user-agent") || "";
  const version = resolveVersion(userAgent);
  c.set("version", version);
  c.set("userAgent", userAgent);
  await next();
}