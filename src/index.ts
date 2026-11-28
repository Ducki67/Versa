import { execSync } from "child_process";
import { createApp } from "./app";
import { config } from "./config";
import { startMatchmaker } from "./matchmaker/server";
import { store } from "./storage/store";
import { flushOnExit } from "./storage/writer";
import { logger } from "./utils/logger";
import { startXmppTcp, startXmppWebsocket } from "./xmpp/server";

function listeningProcesses(port: number): number[] {
  const command = process.platform === "win32"
    ? `powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess"`
    : `lsof -ti tcp:${port} -sTCP:LISTEN`;
  try {
    const output = execSync(command, { stdio: ["ignore", "pipe", "ignore"] }).toString();
    return [...new Set(output.split(/\D+/).map(Number).filter((pid) => pid > 0 && pid !== process.pid))];
  } catch {
    return [];
  }
}

function freePort(port: number) {
  for (const pid of listeningProcesses(port)) {
    try {
      process.kill(pid);
      logger.warn(`Freed port ${port}`, `stopped PID ${pid}`);
    } catch {
      logger.warn(`Port ${port} is busy`, `could not stop PID ${pid}`);
    }
  }
}

if (config.killOccupiedPorts) {
  for (const port of new Set([config.port, config.xmppPort, config.xmppTcpPort, config.matchmakerPort])) freePort(port);
}

store.deleteExpiredTokens();
flushOnExit();

Bun.serve({ fetch: createApp().fetch, port: config.port });
logger.banner(config.port, config.xmppPort, config.matchmakerPort);

if (config.xmppPort === config.matchmakerPort) {
  startMatchmaker(config.matchmakerPort, true);
} else {
  startXmppWebsocket(config.xmppPort);
  startMatchmaker(config.matchmakerPort);
}
startXmppTcp(config.xmppTcpPort);
