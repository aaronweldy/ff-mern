import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import express from "express";
import admin, { db } from "../src/config/firebase-config.js";
import router from "../src/route/league.js";

test("player scores load teams and league together and only read scored weeks", { timeout: 10_000 }, async (t) => {
  let releaseTeams!: () => void;
  const teamsReady = new Promise<void>((resolve) => { releaseTeams = resolve; });
  const reads = new EventTarget();
  let weeklyReads = 0;
  let leagueExists = true;
  let failTeams = false;
  t.mock.method(admin.auth(), "verifyIdToken", async () => ({ uid: "fixture" }));
  t.mock.method(db, "collection", (name: string) => {
    if (name === "teams") {
      return {
        where: () => ({
          get: async () => {
            reads.dispatchEvent(new Event("teams"));
            await teamsReady;
            if (failTeams) throw new Error("teams read failed");
            return { forEach: () => {} };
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
          return { data: () => ({ playerData: {} }) };
        },
      }),
    };
  });

  const app = express();
  app.use(express.json());
  app.use(router);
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
  const request = (week: number) => fetch(`http://127.0.0.1:${port}/fixture/playerScores/`, {
    method: "POST",
    headers: { Authorization: "Bearer fixture", "Content-Type": "application/json" },
    body: JSON.stringify({ week }),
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
  assert.deepEqual(await scored.json(), { teams: [], league: { lastScoredWeek: 2 }, players: {} });
  assert.equal(weeklyReads, 1);

  const unscored = await request(3);
  assert.equal(unscored.status, 200);
  assert.equal(weeklyReads, 1);

  leagueExists = false;
  const missing = await request(2);
  assert.equal(missing.status, 404);
  assert.equal(weeklyReads, 1);

  leagueExists = true;
  failTeams = true;
  const failed = await request(2);
  assert.equal(failed.status, 500);
  assert.equal(await failed.text(), "teams read failed");
  assert.equal(weeklyReads, 1);
});
