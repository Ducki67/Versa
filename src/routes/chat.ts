import { Hono, type Context } from "hono";
import { requireAccountAccess } from "../middleware/auth";
import { GENERAL_CHAT_ROOMS, xmpp } from "../xmpp/service";

const app = new Hono();

const MAX_MEMBERS = 1000;
const LEAVE_TIMEOUT_MS = 3000;
const AFTER_LEAVE_MS = 1000;
const GLOBAL_ROOMS = [GENERAL_CHAT_ROOMS.global, GENERAL_CHAT_ROOMS.athena];

function room(roomName: string) {
  return { roomName, currentMembersCount: xmpp.roomOccupants(roomName), maxMembersCount: MAX_MEMBERS, publicFacingShardName: "" };
}

async function afterGlobalRoomLeft(accountId: string) {
  await xmpp.waitForRoomsLeft(accountId, GLOBAL_ROOMS, LEAVE_TIMEOUT_MS);
  const wait = xmpp.lastRoomLeave(accountId, GLOBAL_ROOMS) + AFTER_LEAVE_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

async function subGameRooms(c: Context) {
  const accountId = c.req.param("accountId")!;
  const denied = requireAccountAccess(c, accountId);
  if (denied) return denied;
  await afterGlobalRoomLeft(accountId);
  const athena = (c.req.param("subGame") ?? "").toLowerCase() === "athena";
  return c.json({
    globalChatRooms: [room(athena ? GENERAL_CHAT_ROOMS.athena : GENERAL_CHAT_ROOMS.global)],
    founderChatRooms: [room(GENERAL_CHAT_ROOMS.founders)],
    bNeedsPaidAccessForGlobalChat: false,
    bNeedsPaidAccessForFounderChat: false,
    bIsGlobalChatDisabled: false,
    bIsFounderChatDisabled: false,
    bIsSubGameGlobalChatDisabled: false,
  });
}

app.post("/fortnite/api/game/v2/chat/:accountId/recommendGeneralChatRooms/:platform", async (c) => {
  const accountId = c.req.param("accountId");
  const denied = requireAccountAccess(c, accountId);
  if (denied) return denied;
  await afterGlobalRoomLeft(accountId);
  return c.json({
    elderChatRooms: [room(GENERAL_CHAT_ROOMS.global)],
    founderChatRooms: [room(GENERAL_CHAT_ROOMS.founders)],
    bIsElder: false,
    bHasFounderChat: true,
  });
});

app.post("/fortnite/api/game/v2/chat/:accountId/recommendGeneralChatRooms/:subGame/:platform", subGameRooms);
app.post("/fortnite/api/game/v2/chat/:accountId/reserveGeneralChatRooms/:subGame/:platform", subGameRooms);

export default app;
