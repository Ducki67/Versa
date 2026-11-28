import type { Context, Next } from "hono";
import { parseBuild } from "../core/build";

export async function detectBuild(c: Context, next: Next) {
  const userAgent = c.req.header("user-agent") ?? "";
  c.set("userAgent", userAgent);
  c.set("build", parseBuild(userAgent));
  await next();
}
