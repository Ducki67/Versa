import { atLeast, type BuildInfo } from "../core/build";

interface SeasonEvent {
  flag: string;
  season: number;
  from?: [number, number];
}

const SEASON_EVENTS: SeasonEvent[] = [
  { flag: "EventFlag.Spring2018Phase1", season: 3 },
  { flag: "EventFlag.Spring2018Phase2", season: 3, from: [3, 1] },
  { flag: "EventFlag.Spring2018Phase3", season: 3, from: [3, 3] },
  { flag: "EventFlag.Spring2018Phase4", season: 3, from: [3, 4] },
  { flag: "EventFlag.Blockbuster2018", season: 4 },
  { flag: "EventFlag.Blockbuster2018Phase1", season: 4 },
  { flag: "EventFlag.Blockbuster2018Phase2", season: 4, from: [4, 3] },
  { flag: "EventFlag.Blockbuster2018Phase3", season: 4, from: [4, 4] },
  { flag: "EventFlag.Blockbuster2018Phase4", season: 4, from: [4, 5] },
  { flag: "EventFlag.RoadTrip2018", season: 5 },
  { flag: "EventFlag.Horde", season: 5 },
  { flag: "EventFlag.Anniversary2018_BR", season: 5 },
  { flag: "EventFlag.LTM_Heist", season: 5 },
  { flag: "EventFlag.LTM_Fortnitemares", season: 6 },
  { flag: "EventFlag.LTM_LilKevin", season: 6 },
  { flag: "EventFlag.Fortnitemares", season: 6, from: [6, 20] },
  { flag: "EventFlag.FortnitemaresPhase1", season: 6, from: [6, 20] },
  { flag: "EventFlag.FortnitemaresPhase2", season: 6, from: [6, 22] },
  { flag: "EventFlag.Frostnite", season: 7 },
  { flag: "EventFlag.LTM_14DaysOfFortnite", season: 7 },
  { flag: "EventFlag.LTE_Festivus", season: 7 },
  { flag: "EventFlag.LTM_WinterDeimos", season: 7 },
  { flag: "EventFlag.Spring2019", season: 8 },
  { flag: "EventFlag.Spring2019.Phase1", season: 8 },
  { flag: "EventFlag.Spring2019.Phase2", season: 8, from: [8, 10] },
  { flag: "EventFlag.LTM_Ashton", season: 8 },
  { flag: "EventFlag.LTM_Goose", season: 8 },
  { flag: "EventFlag.LTM_HighStakes", season: 8 },
  { flag: "EventFlag.LTE_BootyBay", season: 8 },
  { flag: "EventFlag.Season9.Phase1", season: 9 },
  { flag: "EventFlag.Season9.Phase2", season: 9, from: [9, 20] },
  { flag: "EventFlag.Anniversary2019_BR", season: 9 },
  { flag: "EventFlag.LTM_14DaysOfSummer", season: 9 },
  { flag: "EventFlag.Mayday", season: 10 },
  { flag: "EventFlag.Season10.Phase2", season: 10 },
  { flag: "EventFlag.Season10.Phase3", season: 10 },
  { flag: "EventFlag.LTE_BlackMonday", season: 10 },
  { flag: "EventFlag.S10_Oak", season: 10 },
  { flag: "EventFlag.S10_Mystery", season: 10 },
  { flag: "EventFlag.LTE_CoinCollectXP", season: 11 },
  { flag: "EventFlag.LTE_Fortnitemares2019", season: 11 },
  { flag: "EventFlag.LTE_Galileo", season: 11 },
  { flag: "EventFlag.LTE_WinterFest2019", season: 11 },
  { flag: "EventFlag.HolidayDeco", season: 11, from: [11, 30] },
  { flag: "EventFlag.Winterfest.Tree", season: 11, from: [11, 30] },
  { flag: "EventFlag.LTE_WinterFest", season: 11, from: [11, 30] },
];

export function activeEventFlags(build: BuildInfo): string[] {
  const flags = [`EventFlag.Season${build.season}`, `EventFlag.LobbySeason${build.season}`];
  for (const event of SEASON_EVENTS) {
    if (event.season !== build.season) continue;
    if (event.from && !atLeast(build, event.from[0], event.from[1])) continue;
    flags.push(event.flag);
  }
  return flags;
}

export function seasonTemplateId(build: BuildInfo): string {
  return `AthenaSeason:athenaseason${build.season}`;
}
