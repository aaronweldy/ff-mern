import { isDeepStrictEqual } from "node:util";
import type { FinalizedLineup, Team } from "@ff-mern/ff-types";
import { TeamUpdateError } from "./lineupLocks.js";

export function applyWeekEdit(
  previous: Team,
  submitted: Team,
  week: number,
  original: FinalizedLineup
) {
  const info = previous.weekInfo[week];
  const lineup = submitted.weekInfo?.[week]?.finalizedLineup;
  if (!Number.isInteger(week) || week < 1 || !info || !lineup)
    throw new TeamUpdateError(400, "Invalid lineup week.");
  if (!isDeepStrictEqual(info.finalizedLineup, original))
    throw new TeamUpdateError(
      409,
      "This lineup changed. Review the refreshed lineup and try again."
    );
  const weekInfo = [...previous.weekInfo];
  weekInfo[week] = { ...info, finalizedLineup: lineup };
  return { ...previous, weekInfo };
}

export function validateLineup(lineup: FinalizedLineup, week: number) {
  const seen = new Set<string>();
  const names = new Set<string>();
  const invalid = (reason: string): never => {
    throw new TeamUpdateError(422, `Week ${week}: ${reason}`);
  };
  if (!lineup || typeof lineup !== "object" || Array.isArray(lineup))
    invalid("Invalid lineup.");
  for (const [slot, rows] of Object.entries(lineup)) {
    if (!Array.isArray(rows)) invalid("Invalid slot.");
    for (const player of rows) {
      if (
        !player ||
        player.lineup !== slot ||
        typeof player.fullName !== "string"
      )
        invalid(`Incorrect slot label in ${slot}.`);
      if (!player.fullName) continue;
      if (slot !== "bench" && !slot.split("/").includes(player.position))
        invalid(`${player.fullName} is ineligible for ${slot}.`);
      const key =
        typeof player.sanitizedName === "string" &&
        player.sanitizedName.trim().toLowerCase();
      const name = player.fullName.trim().toLowerCase();
      if (!name || names.has(name))
        invalid(`Missing or duplicate player ${player.fullName}.`);
      names.add(name);
      if (!key || seen.has(key))
        invalid(`Missing or duplicate player identity for ${player.fullName}.`);
      seen.add(key);
    }
  }
  for (const [slot, rows] of Object.entries(lineup)) {
    if (slot === "bench") continue;
    for (const player of rows) {
      if (!player.backup || player.backup === "None") continue;
      if (
        !lineup.bench?.some(
          (p) =>
            p.fullName === player.backup && slot.split("/").includes(p.position)
        )
      )
        invalid(`Select an eligible bench backup for ${player.fullName}.`);
    }
  }
}

export function prepareLineupWrites(previous: Team, next: Team) {
  const changes: object[] = [];
  if (
    !Array.isArray(next.weekInfo) ||
    next.weekInfo.length !== previous.weekInfo.length
  )
    throw new TeamUpdateError(400, "Invalid week list.");
  next.weekInfo.forEach((info, week) => {
    const before = previous.weekInfo[week].finalizedLineup;
    const after = info?.finalizedLineup;
    if (isDeepStrictEqual(before, after)) return;
    validateLineup(after, week);
    // A prior substitution must not mask a correction while awaiting rescoring.
    delete info.scoringLineup;
    delete info.substitutions;
    for (const slot of new Set([
      ...Object.keys(before),
      ...Object.keys(after),
    ])) {
      const rows = (lineup: FinalizedLineup) =>
        (lineup[slot as keyof FinalizedLineup] || []).map((p) => ({
          player: p.fullName,
          backup: p.backup || "",
          label: p.lineup,
        }));
      const from = rows(before);
      const to = rows(after);
      if (!isDeepStrictEqual(from, to))
        changes.push({
          event: "lineup_changed",
          leagueId: previous.league,
          teamId: previous.id,
          week,
          slot,
          from,
          to,
        });
    }
  });
  return changes;
}
