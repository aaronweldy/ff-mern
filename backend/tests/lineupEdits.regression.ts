import { test } from "node:test";
import assert from "node:assert/strict";
import { FinalizedPlayer, RosteredPlayer, Team } from "@ff-mern/ff-types";
import type {
  FinalizedLineup,
  LineupSettings,
  PlayerScoreData,
} from "@ff-mern/ff-types";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { editTeamLineup } =
  require("../../frontend/src/hooks/useTeamTable.ts") as typeof import("../../frontend/src/hooks/useTeamTable.js");
const { getWeeklyLineup } =
  require("../../frontend/src/Components/utils/getWeeklyLineup.ts") as typeof import("../../frontend/src/Components/utils/getWeeklyLineup.js");
import {
  applyWeekEdit,
  prepareLineupWrites,
  validateLineup,
} from "../src/utils/lineupWrites.js";
import { resolveScoringLineup } from "../src/utils/scoringResolution.js";
import { buildProjectedLineup } from "../src/utils/projectedLineup.js";

const player = (name: string, slot: "RB" | "bench") =>
  new FinalizedPlayer(name, "RB", "BUF", slot);
const fixture = () => {
  const team = new Team("Example", "League", "owner", false, 3);
  team.weekInfo[1] = {
    ...team.weekInfo[1],
    finalizedLineup: {
      RB: [player("A", "RB"), player("B", "RB")],
      bench: [player("C", "bench"), player("D", "bench")],
    } as FinalizedLineup,
  };
  team.rosteredPlayers = ["A", "B", "C", "New"].map(
    (n) => new RosteredPlayer(n, "BUF", "RB")
  );
  return JSON.parse(JSON.stringify(team)) as Team;
};
const view = (team: Team) =>
  getWeeklyLineup(1, team, { RB: 2 } as LineupSettings, 3);

test("commissioner corrects first RB, keeps historical roster, rescores without bench points", () => {
  const team = fixture();
  const rows = view(team);
  const edited = editTeamLineup(
    team,
    1,
    rows,
    rows.RB[0],
    "starters",
    rows.bench[0]
  )!;
  const current = structuredClone(team);
  current.weekInfo[2].weekScore = 99;
  current.weekInfo[1].substitutions = [
    { starter: "A", backup: "D", slot: "RB" },
  ];
  const saved = applyWeekEdit(current, edited, 1, rows);
  assert.equal(prepareLineupWrites(current, saved).length, 2);
  assert.equal(saved.weekInfo[2].weekScore, 99);
  assert.equal(saved.weekInfo[1].substitutions, undefined);
  assert.deepEqual(
    view(saved).RB.map((p) => p.fullName),
    ["C", "B"]
  );
  assert.deepEqual(
    view(saved).bench.map((p) => p.fullName),
    ["A", "D"]
  );
  assert.deepEqual(team, fixture());
  assert.throws(() => applyWeekEdit(saved, edited, 1, rows), /changed/);
  const scores = Object.fromEntries(
    ["a", "b", "c", "d"].map((n, i) => [
      n,
      { team: "BUF", statistics: { G: "1" }, scoring: { totalPoints: i + 1 } },
    ])
  ) as PlayerScoreData;
  assert.equal(resolveScoringLineup(saved, 1, scores, new Set()).weekScore, 5);
});

test("owner fills second empty RB from bench, assigns, clears and promotes a backup", () => {
  let team = fixture();
  const settings = { RB: 2 } as LineupSettings;
  const current = () => getWeeklyLineup(2, team, settings, 2);
  let rows = current();
  team = editTeamLineup(team, 2, rows, rows.bench[1], "bench", rows.RB[1])!;
  rows = current();
  assert.deepEqual(
    rows.RB.map((p) => p.fullName),
    ["", "B"]
  );
  team = editTeamLineup(team, 2, rows, rows.RB[1], "backup", rows.bench[0])!;
  rows = current();
  assert.equal(rows.RB[1].backup, "A");
  const cleared = editTeamLineup(
    team,
    2,
    rows,
    rows.RB[1],
    "backup",
    player("", "bench")
  )!;
  assert.equal(cleared.weekInfo[2].finalizedLineup.RB[1].backup, "");
  team = editTeamLineup(team, 2, rows, rows.RB[0], "starters", rows.bench[0])!;
  rows = current();
  assert.equal(rows.RB[1].backup, "");
  assert.equal(
    editTeamLineup(team, 2, rows, player("B", "RB"), "bench"),
    undefined
  );
  team = editTeamLineup(team, 2, rows, rows.RB[1], "bench")!;
  assert.equal(current().RB[1].fullName, "");
  validateLineup(current(), 2);
});

test("malformed commissioner submissions fail and quickset clears promoted backups", () => {
  const team = fixture();
  const rows = view(team);
  rows.RB[0].lineup = "bench";
  assert.throws(() => validateLineup(rows, 1), /slot label/);
  rows.RB[0].lineup = "RB";
  rows.bench.push(player("A", "bench"));
  assert.throws(() => validateLineup(rows, 1), /duplicate/);
  rows.bench.pop();
  rows.RB[0].backup = "C";
  const projected = buildProjectedLineup(team.rosteredPlayers, rows, {
    "rb:a": 10,
    "rb:b": 1,
    "rb:c": 12,
  });
  assert.equal(projected.RB.find((p) => p.fullName === "A")?.backup, "");
  validateLineup(projected, 1);
});
