import { Hono } from "hono";
import { nowIso } from "../core/ids";
import { rotationEnd } from "../shop/layout";
import { activeEventFlags, seasonTemplateId } from "../timeline/events";

const app = new Hono();

const SINCE = "2020-01-01T00:00:00.000Z";
const UNTIL = "9999-01-01T00:00:00.000Z";

app.get("/fortnite/api/calendar/v1/timeline", (c) => {
  const build = c.get("build");
  const storeEnd = rotationEnd();
  const activeEvents = activeEventFlags(build).map((eventType) => ({ eventType, activeUntil: UNTIL, activeSince: SINCE }));

  return c.json({
    channels: {
      "client-matchmaking": { states: [], cacheExpire: UNTIL },
      "client-events": {
        states: [
          {
            validFrom: SINCE,
            activeEvents,
            state: {
              activeStorefronts: [],
              eventNamedWeights: {},
              seasonNumber: build.season,
              seasonTemplateId: seasonTemplateId(build),
              matchXpBonusPoints: 0,
              seasonBegin: SINCE,
              seasonEnd: UNTIL,
              seasonDisplayedEnd: UNTIL,
              weeklyStoreEnd: storeEnd,
              stwEventStoreEnd: UNTIL,
              stwWeeklyStoreEnd: UNTIL,
              sectionStoreEnds: { Featured: storeEnd, Daily: storeEnd },
              dailyStoreEnd: storeEnd,
            },
          },
        ],
        cacheExpire: storeEnd,
      },
    },
    eventsTimeOffsetHrs: 0,
    cacheIntervalMins: 10,
    currentTime: nowIso(),
  });
});

export default app;
