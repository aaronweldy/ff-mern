import {
  FinalizedLineup,
  FinalizedPlayer,
  Position,
  Team,
} from "@ff-mern/ff-types";

// Resolve both rows by reference in the displayed snapshot. Two empty slots
// can have identical names, positions and teams.
export const editTeamLineup = (
  team: Team,
  week: number,
  displayed: FinalizedLineup,
  selected: FinalizedPlayer,
  action: string,
  other?: FinalizedPlayer
): Team | undefined => {
  const index = displayed[selected.lineup]?.indexOf(selected) ?? -1;
  if (index < 0) return;
  const lineup = { ...displayed, bench: [...displayed.bench] };
  const slot = selected.lineup;
  if (slot !== "bench") lineup[slot] = [...displayed[slot]];

  if (action === "backup") {
    if (slot === "bench" || !selected.fullName) return;
    if (
      other?.fullName &&
      (!lineup.bench.includes(other) ||
        !slot.split("/").includes(other.position))
    )
      return;
    lineup[slot][index] = { ...selected, backup: other?.fullName || "" };
  } else if (!other) {
    if (slot === "bench" || !selected.fullName) return;
    lineup.bench.push({ ...selected, lineup: "bench", backup: "" });
    lineup[slot][index] = new FinalizedPlayer(
      "",
      selected.position,
      "None",
      slot
    );
  } else {
    const [starter, reserve] =
      slot === "bench" ? [other, selected] : [selected, other];
    const target = starter.lineup;
    const row = displayed[target]?.indexOf(starter) ?? -1;
    const benchRow = lineup.bench.indexOf(reserve);
    if (
      target === "bench" ||
      row < 0 ||
      benchRow < 0 ||
      !target.split("/").includes(reserve.position)
    )
      return;
    lineup[target] = [...displayed[target]];
    lineup[target][row] = { ...reserve, lineup: target, backup: "" };
    if (starter.fullName)
      lineup.bench[benchRow] = { ...starter, lineup: "bench", backup: "" };
    else lineup.bench.splice(benchRow, 1);
    for (const pos of Object.keys(lineup) as Position[]) {
      if (pos === "bench") continue;
      lineup[pos] = lineup[pos].map((player) =>
        player.backup === reserve.fullName ? { ...player, backup: "" } : player
      );
    }
  }
  const weekInfo = [...team.weekInfo];
  weekInfo[week] = { ...weekInfo[week], finalizedLineup: lineup };
  return { ...team, weekInfo };
};
