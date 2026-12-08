import assert from "node:assert/strict";
import { test } from "node:test";
import admin from "firebase-admin";
import { getCurrentSeason } from "@ff-mern/ff-types";
import { runScoresForAllLeagues } from "../lib/index.js";

test("scheduled scoring logs HTTP 400 once per run and retries server errors", async (t) => {
  const url = "https://backend.invalid";
  const env = { SERVER_URL: url, SCORING_SERVICE_TOKEN: "fixture" };
  for (const [key, value] of Object.entries(env)) {
    const original = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
  }
  t.mock.method(admin.firestore(), "collection", (name) => {
    assert.equal(name, "leagues");
    return { get: async () => ({ empty: false, docs: [{ id: "rejected" }, { id: "transient" }] }) };
  });
  const warnings = t.mock.method(console, "warn", () => {});
  const attempts = { rejected: 0, transient: 0 };
  t.mock.method(globalThis, "fetch", async (input, init) => {
    if (input.endsWith("/games.csv")) {
      return new Response(
        `season,week,game_type,home_team,away_team,home_score,away_score\n${getCurrentSeason()},2,REG,BUF,MIA,24,17`
      );
    }
    const match = input.match(/^https:\/\/backend\.invalid\/api\/v1\/league\/(rejected|transient)\/runScores\/$/);
    assert.ok(match, input);
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), { week: 2 });
    const league = match[1];
    attempts[league]++;
    if (league === "rejected") return new Response("Week is out of range", { status: 400 });
    if (attempts.transient === 1) return new Response("Temporarily unavailable", { status: 503 });
    return Response.json({ updated: true });
  });

  const event = { jobName: "fixture", scheduleTime: new Date().toISOString() };
  await runScoresForAllLeagues.run(event);
  assert.deepEqual(attempts, { rejected: 1, transient: 2 });
  const rejections = () => warnings.mock.calls
    .map(({ arguments: args }) => args)
    .filter(([message]) => message.startsWith("runScores rejected"));
  assert.deepEqual(rejections(), [["runScores rejected league rejected, week 2: HTTP 400", "Week is out of range"]]);

  await runScoresForAllLeagues.run(event);
  assert.deepEqual(attempts, { rejected: 2, transient: 3 });
  assert.equal(rejections().length, 2);
});
