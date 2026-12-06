import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { FullTeamToAbbreviation, getCurrentSeason } from "@ff-mern/ff-types";
import express from "express";
import { db } from "../src/config/firebase-config.js";
import router from "../src/route/nflData.js";

test("defense rankings serve the cached sample during one refresh and recover on a cache miss", { timeout: 10_000 }, async (t) => {
  const season = getCurrentSeason();
  let now = Date.now();
  t.mock.method(Date, "now", () => now);

  const teams = Object.values(FullTeamToAbbreviation);
  const schedule = ["season,week,game_type,game_id,home_team,away_team,home_score,away_score"];
  const numericFields =
    "completions,attempts,passing_yards,passing_tds,passing_interceptions,carries,rushing_yards,rushing_tds,receptions,targets,receiving_yards,receiving_tds,fumbles_lost_total,fg_made,fg_att,fg_made_0_19,fg_made_20_29,fg_made_30_39,fg_made_40_49,fg_made_50_59,fg_made_60_,pat_made,pat_att";
  const stats = [
    `player_id,player_display_name,position,season,season_type,game_id,team,opponent_team,${numericFields}`,
  ];
  const zeros = numericFields.split(",").map(() => 0);
  for (let i = 0; i < teams.length; i += 2) {
    const [home, away] = [teams[i], teams[i + 1]];
    const game = `game${i}`;
    schedule.push([season, 2, "REG", game, home, away, 10, 7].join(","));
    for (const position of ["QB", "RB", "WR", "TE", "K"]) {
      stats.push([`${game}${position}`, `Home ${position}`, position, season, "REG", game, home, away, ...zeros].join(","));
    }
    stats.push([`${game}visitor`, "Away QB", "QB", season, "REG", game, away, home, ...zeros].join(","));
  }

  const cached = {
    data: {},
    metadata: {
      source: "nflverse",
      season,
      throughWeek: 1,
      gamesPlayed: {},
      fetchedAt: new Date(now - 600_000).toISOString(),
      stale: false,
    },
  };
  let stored: unknown = cached;
  let writes = 0;
  let requestedSchedule = 0;
  let failSchedule = false;
  let releaseSchedule: () => void;
  const waitingForSchedule = new Promise<void>((resolve) => { releaseSchedule = resolve; });
  let committed: () => void;
  const firstCommit = new Promise<void>((resolve) => { committed = resolve; });
  const reference = {
    id: "test-rankings",
    get: async () => ({ data: () => stored }),
  };
  t.mock.method(db, "collection", (name: string) => {
    assert.equal(name, "nflverseDefenseRankings");
    return { doc: () => reference };
  });
  t.mock.method(db, "runTransaction", async (callback) => {
    const result = await callback({
      get: () => reference.get(),
      set: (_reference, value: unknown) => { stored = value; writes++; },
    });
    committed();
    return result;
  });
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/games.csv")) {
      requestedSchedule++;
      await waitingForSchedule;
      return failSchedule ? new Response(null, { status: 503 }) : new Response(schedule.join("\n"));
    }
    if (url.endsWith(`/stats_player_week_${season}.csv`)) {
      return new Response(stats.join("\n"));
    }
    assert.match(url, /^http:\/\/127\.0\.0\.1:/);
    return realFetch(url, init);
  });

  const app = express();
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    releaseSchedule();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const { port } = server.address() as AddressInfo;
  const request = async () => {
    const response = await fetch(`http://127.0.0.1:${port}/nflDefenseStats/`, {
      signal: AbortSignal.timeout(5000),
    });
    return { status: response.status, body: await response.json() };
  };

  const staleResponses = await Promise.all([request(), request()]);
  for (const response of staleResponses) {
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      ...cached,
      metadata: { ...cached.metadata, stale: true },
    });
  }
  assert.equal(requestedSchedule, 1);
  assert.equal(writes, 0);

  releaseSchedule();
  await firstCommit;
  const fresh = await request();
  assert.equal(fresh.status, 200);
  assert.equal(fresh.body.metadata.stale, false);
  assert.equal(fresh.body.metadata.throughWeek, 2);
  assert.equal(writes, 1);

  now += 600_000;
  failSchedule = true;
  stored = undefined;
  assert.equal((await request()).status, 503);
  assert.equal(writes, 1);

  failSchedule = false;
  const recovered = await request();
  assert.equal(recovered.status, 200);
  assert.equal(recovered.body.metadata.stale, false);
  assert.equal(writes, 2);
});
