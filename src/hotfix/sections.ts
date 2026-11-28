import { config, type XmppTransportSetting } from "../config";
import { urlHost } from "../core/address";
import type { BuildInfo } from "../core/build";

const WEBSOCKET_XMPP_FROM_MAJOR = 8;
const CHAT_MANAGER_SWITCH_CHANGELIST = 4629139;

export function xmppTransportFor(build: BuildInfo, setting: XmppTransportSetting = config.xmppTransport): "tcp" | "ws" {
  if (setting !== "auto") return setting;
  return build.major < WEBSOCKET_XMPP_FROM_MAJOR ? "tcp" : "ws";
}

function section(name: string, lines: string[]): string {
  return [`[${name}]`, ...lines, ""].join("\r\n");
}

export function xmppEndpoint(build: BuildInfo, address: string): string {
  return xmppTransportFor(build) === "ws" ? `ws://${urlHost(address)}:${config.xmppPort}` : `tcp://${urlHost(address)}:${config.xmppTcpPort}`;
}

export function engineSections(build: BuildInfo, address: string): string {
  const transport = xmppTransportFor(build);
  const xmpp = transport === "ws"
    ? ["bUseSSL=false", `ServerAddr="ws://${urlHost(address)}"`, `ServerPort=${config.xmppPort}`]
    : ["bUseSSL=false", `ServerAddr=${address}`, `ServerPort=${config.xmppTcpPort}`];
  return [
    section("OnlineSubsystemMcp.XMPP", xmpp),
    section("OnlineSubsystemMcp.Xmpp Prod", xmpp),
    section("XMPP", [`bEnableWebsockets=${transport === "ws"}`]),
  ].join("\r\n");
}

export function gameSections(build: BuildInfo): string {
  const chatManager = ["bIsAthenaGlobalChatEnabled=true"];
  if (build.changelist >= CHAT_MANAGER_SWITCH_CHANGELIST) {
    chatManager.push("bShouldRequestGeneralChatRooms=true", "bShouldJoinGlobalChat=true", "bShouldJoinFounderChat=true");
  }
  return [
    section("/Script/FortniteGame.FortOnlineAccount", ["bIsAthenaGlobalChatEnabled=true"]),
    section("/Script/FortniteGame.FortChatManager", chatManager),
  ].join("\r\n");
}
