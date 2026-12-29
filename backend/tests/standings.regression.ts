import assert from "node:assert/strict";
import { test } from "node:test";
import { readStandings, rememberStanding } from "../src/utils/standings.js";
import type { Team } from "@ff-mern/ff-types";

test("standings refresh only changed teams at the checked snapshot", async () => {
  const version = (n: number) => ({ n, isEqual: (other: { n: number }) => other.n === n });
  const document = (id: string, n: number) => ({
    id,
    ref: id,
    updateTime: version(n),
    data: () => ({
      id, name: id, league: "test", owner: "owner", ownerName: "user", logo: "logo",
      rosteredPlayers: ["not part of the response"],
      weekInfo: [{ weekScore: 0, addedPoints: 0 }, {
        weekScore: n * 10, addedPoints: -2, finalizedLineup: { QB: ["private detail"] },
      }],
    }),
  });
  const one = document("one", 1);
  const two = document("two", 1);
  let docs = [one, two];
  const batches: string[][] = [];
  const readTime = version(10);
  const db = {
    collection: (name: string) => {
      assert.equal(name, "teams");
      return {
        where: (...args: string[]) => {
          assert.deepEqual(args, ["league", "==", "test"]);
          return {
            select: (...fields: string[]) => {
              assert.deepEqual(fields, []);
              return { get: async () => ({ docs, readTime }) };
            },
          };
        },
      };
    },
    runTransaction: async (run, options) => {
      assert.deepEqual(options, { readOnly: true, readTime });
      return run({
        getAll: async (...refs: string[]) => {
          batches.push(refs);
          return docs.filter((doc) => refs.includes(doc.id)).reverse();
        },
      });
    },
  } as unknown as FirebaseFirestore.Firestore;
  const read = () => readStandings(db, "test");
  const cold = await read();
  assert.deepEqual(cold.teams.map((team) => team.id), ["one", "two"]);
  assert.deepEqual(cold.teams[0], {
    id: "one", name: "one", owner: "owner", ownerName: "user", logo: "logo", points: [0, 8],
  });
  assert.equal(cold.reads, 2);
  assert.equal((await read()).reads, 0);

  docs = [document("one", 2), two];
  assert.deepEqual((await read()).teams.map((team) => team.points[1]), [18, 8]);
  const three = document("three", 3);
  const beforeScoring = three.data();
  rememberStanding(
    three as unknown as FirebaseFirestore.DocumentSnapshot,
    beforeScoring as unknown as Team
  );
  beforeScoring.weekInfo[1].weekScore = 999;
  docs = [three];
  assert.deepEqual((await read()).teams.map((team) => team.points[1]), [28]);
  docs = [];
  assert.deepEqual((await read()).teams, []);
  assert.deepEqual(batches, [["one", "two"], ["one"]]);
});
