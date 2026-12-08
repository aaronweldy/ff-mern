import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import express from "express";
import admin, { db } from "../src/config/firebase-config.js";
import router from "../src/route/league.js";
import { logRequestTiming } from "../src/middleware/requestTiming.js";

test("player scores load teams and league together and only read scored weeks", { timeout: 10_000 }, async (t) => {
  let releaseTeams!: () => void;
  const teamsReady = new Promise<void>((resolve) => { releaseTeams = resolve; });
  const reads = new EventTarget();
  const team = { id: "fixture-team", name: "Café", weekInfo: [], rosteredPlayers: [] };
  const storedScores = {
    "fixture quarterback": {
      team: "BUF",
      position: "QB",
      statistics: { Player: "Fixture Quarterback (BUF)" },
      scoring: { totalPoints: 7, categories: {} },
    },
  };
  let teamsReads = 0;
  let weeklyReads = 0;
  const logs: Record<string, unknown>[] = [];
  t.mock.method(console, "log", (message: string) => {
    if (typeof message === "string" && message.startsWith('{"event":"http_request"')) logs.push(JSON.parse(message));
  });
  let leagueExists = true;
  let failTeams = false;
  t.mock.method(admin.auth(), "verifyIdToken", async () => ({ uid: "fixture" }));
  t.mock.method(db, "collection", (name: string) => {
    if (name === "teams") {
      return {
        where: () => ({
          get: async () => {
            teamsReads++;
            reads.dispatchEvent(new Event("teams"));
            await teamsReady;
            if (failTeams) throw new Error("teams read failed");
            return { forEach: (visit) => visit({ data: () => team }) };
          },
        }),
      };
    }
    return {
      doc: () => ({
        get: async () => {
          if (name === "leagues") {
            reads.dispatchEvent(new Event("league"));
            return { data: () => leagueExists ? { lastScoredWeek: 2 } : undefined };
          }
          assert.equal(name, "leagueScoringData");
          weeklyReads++;
          return { data: () => ({ playerData: storedScores }) };
        },
      }),
    };
  });

  const app = express();
  app.use(logRequestTiming);
  app.use(express.json());
  app.use("/api/v1/league", router);
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).send(err.message);
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    releaseTeams();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const { port } = server.address() as AddressInfo;
  const leagueUrl = `http://127.0.0.1:${port}/api/v1/league/fixture`;
  const request = (week: number, scoresOnly?: boolean) => fetch(`${leagueUrl}/playerScores/`, {
    method: "POST",
    headers: { Authorization: "Bearer fixture", "Content-Type": "application/json" },
    body: JSON.stringify({ week, scoresOnly }),
    signal: AbortSignal.timeout(5000),
  });

  const readsStarted = Promise.all([once(reads, "teams"), once(reads, "league")]);
  const pending = request(2);
  await Promise.race([
    readsStarted,
    pending.then(() => { throw new Error("request completed before both reads started"); }),
  ]);
  assert.equal(weeklyReads, 0);
  releaseTeams();
  const scored = await pending;
  assert.equal(scored.status, 200);
  assert.match(scored.headers.get("server-timing") ?? "", /firestore-teams;dur=/);
  assert.match(scored.headers.get("server-timing") ?? "", /firestore-league;dur=/);
  assert.match(scored.headers.get("server-timing") ?? "", /firestore-player-scores;dur=/);
  assert.deepEqual(await scored.json(), { teams: [team], league: { lastScoredWeek: 2 }, players: storedScores });
  assert.equal(weeklyReads, 1);

  const unscored = await request(3);
  assert.equal(unscored.status, 200);
  assert.equal(weeklyReads, 1);

  leagueExists = false;
  const missing = await request(2);
  assert.equal(missing.status, 404);
  assert.equal(weeklyReads, 1);

  leagueExists = true;
  const teamResponse = await fetch(`${leagueUrl}/teams/`);
  const json = JSON.stringify({ teams: [team] });
  assert.equal(teamResponse.status, 200);
  assert.equal(await teamResponse.text(), json);
  const teamLog = logs.find((entry) => entry.method === "GET");
  assert.ok(teamLog);
  assert.ok(Number.isFinite(teamLog.firestoreTeamsQueryMs));
  assert.ok(Number.isFinite(teamLog.firestoreTeamsDecodeMs));
  assert.equal(teamLog.firestoreTeamsDocuments, 1);
  assert.equal(teamLog.teamsResponseBytes, Buffer.byteLength(json, "utf8"));

  const matched = await fetch(`${leagueUrl}/teams/`, {
    cache: "force-cache",
    headers: { "If-None-Match": teamResponse.headers.get("etag") ?? "" },
  });
  assert.equal(matched.status, 304);
  assert.equal(logs.find((entry) => entry.status === 304)?.teamsResponseBytes, Buffer.byteLength(json, "utf8"));

  failTeams = true;
  const previousTeamsReads = teamsReads;
  const scoresOnly = await request(2, true);
  assert.equal(scoresOnly.status, 200);
  assert.deepEqual(await scoresOnly.json(), { players: storedScores });
  assert.doesNotMatch(scoresOnly.headers.get("server-timing") ?? "", /firestore-teams/);
  const unscoredOnly = await request(3, true);
  assert.equal(unscoredOnly.status, 200);
  assert.deepEqual(await unscoredOnly.json(), { players: {} });
  assert.equal(teamsReads, previousTeamsReads);
  assert.equal(weeklyReads, 2);

  const failed = await request(2);
  assert.equal(failed.status, 500);
  assert.equal(await failed.text(), "teams read failed");
  assert.equal(weeklyReads, 2);
});
