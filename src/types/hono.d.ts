import type { BuildInfo } from "../core/build";

declare module "hono" {
  interface ContextVariableMap {
    build: BuildInfo;
    userAgent: string;
    accountId: string;
    displayName: string;
    tokenData: Record<string, unknown>;
    accessToken: string;
    isUserToken: boolean;
    clientId: string;
  }
}
