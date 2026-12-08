import { performance } from "node:perf_hooks";
import {
  DatabasePlayer,
  League,
  PlayerScoreData,
  RosteredPlayer,
  SinglePosition,
  Team,
  AbbreviatedNflTeam,
  Week,
  getCurrentSeason,
  AbbreviationToFullTeam,
} from "@ff-mern/ff-types";
import { db } from "../config/firebase-config.js";
import { get } from './tableScraper.js';
import { calculatePlayerScore } from "./scoring.js";
import { loadNflverseWeeklyStats } from "./nflverseWeekStats.js";
import { readOrRefreshNflverseStats } from "./nflverseStatsCache.js";

import {
  projectionPositions,
  readProjectionCache,
} from "./projectionCache.js";

import { loadSleeperProjections } from "./sleeperProjections.js";

export type ScrapedPlayer = Record<string, string>;
export const positions = [...projectionPositions];
export const longPositions = [
  "Quarterbacks",
  "Running Backs",
  "Wide Receivers",
  "Tight Ends",
];

const projectionInflight = new Map<string, Promise<Record<string, number>>>();

export const fetchPlayerProjections = async (week: Week) => {
  const season = getCurrentSeason();
  const cacheKey = `${season}week${week}`;
  const inflight = projectionInflight.get(cacheKey);
  if (inflight) return inflight;
  const load = (async () => {
    const reference = db.collection("playerProjections").doc(cacheKey);
    const cached = readProjectionCache((await reference.get()).data());
    if (cached) return cached;
    const fresh = await loadSleeperProjections(season, Number(week));
    await reference.set(fresh);
    return fresh.projections;
  })();
  projectionInflight.set(cacheKey, load);
  try {
    return await load;
  } finally {
    projectionInflight.delete(cacheKey);
  }
};

export const fetchPlayers = () => {
  return new Promise<RosteredPlayer[]>(async (resolve, _) => {
    const players: RosteredPlayer[] = [];
    const kickerUrl = "https://www.fantasypros.com/nfl/projections/k.php";
    const kickerData = await get(kickerUrl);
    for (const player of kickerData[0]) {
      const lastSpaceIndex = player["Player"].lastIndexOf(" ");
      const name = player["Player"].slice(0, lastSpaceIndex);
      const team = player["Player"].slice(lastSpaceIndex + 1);
      players.push(new RosteredPlayer(name, team, "K"));
    }
    for (const [abbrevTeam, fullTeam] of Object.entries(
      AbbreviationToFullTeam
    )) {
      const url = `https://www.fantasypros.com/nfl/depth-chart/${fullTeam
        .split(" ")
        .join("-")}.php`;
      const tableData = await get(url);
      for (let i = 0; i < longPositions.length; ++i) {
        for (const player of tableData[i]) {
          players.push(
            new RosteredPlayer(
              player[longPositions[i]],
              abbrevTeam as AbbreviatedNflTeam,
              positions[i].toUpperCase() as SinglePosition
            )
          );
        }
      }
    }
    resolve(players);
  });
};

const nflverseInflight = new Map<
  string,
  Promise<Record<string, DatabasePlayer>>
>();

export const fetchNflverseWeeklyStats = async (
  season: number,
  week: number
): Promise<Record<string, DatabasePlayer>> => {
  const cacheKey = `${season}week${week}`;
  const inflight = nflverseInflight.get(cacheKey);
  if (inflight) return inflight;

  const loadAndCache = readOrRefreshNflverseStats(
    db.collection("nflverseWeekStats").doc(cacheKey),
    () => loadNflverseWeeklyStats(season, week)
  );
  nflverseInflight.set(cacheKey, loadAndCache);
  try {
    return await loadAndCache;
  } finally {
    nflverseInflight.delete(cacheKey);
  }
};

export const scoreAllPlayers = async (
  league: League,
  leagueId: string,
  week: number,
  persist = true
) => {
  const data: PlayerScoreData = {};
  const stats = await fetchNflverseWeeklyStats(getCurrentSeason(), week);
  if (Object.keys(stats).length === 0) {
    return data;
  }
  Object.entries(stats).forEach(([sanitizedName, statistics]) => {
    const player = new RosteredPlayer(
      statistics.Player.slice(0, statistics.Player.indexOf("(") - 1),
      statistics.team as AbbreviatedNflTeam,
      statistics.position.toUpperCase() as SinglePosition
    );
    const score = calculatePlayerScore(
      statistics,
      player.position,
      league.scoringSettings
    );
    data[sanitizedName] = {
      team: statistics.team as AbbreviatedNflTeam,
      position: player.position,
      scoring: {
        totalPoints: score.totalPoints,
        categories: score.categories,
      },
      statistics,
    };
  });
  const yearWeek = getCurrentSeason() + week.toString();
  if (persist) await db
    .collection("leagueScoringData")
    .doc(yearWeek + leagueId)
    .set({ playerData: data });
  return data;
};

type TeamsReadTiming = {
  queryMs: number;
  decodeMs: number;
  documents: number;
};

export const getTeamsInLeague = async (
  id: string,
  recordTiming?: (timing: TeamsReadTiming) => void
) => {
  const startedAt = performance.now();
  const snapshot = await db.collection("teams").where("league", "==", id).get();
  const receivedAt = performance.now();
  const teams: Team[] = [];
  snapshot.forEach((document) => {
    teams.push(document.data() as Team);
  });
  recordTiming?.({
    queryMs: Number((receivedAt - startedAt).toFixed(1)),
    decodeMs: Number((performance.now() - receivedAt).toFixed(1)),
    documents: teams.length,
  });
  return teams;
};
