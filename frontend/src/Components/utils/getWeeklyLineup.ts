import {
  Team,
  LineupSettings,
  Position,
  SinglePosition,
  FinalizedPlayer,
  FinalizedLineup,
  AbbreviatedNflTeam,
  lineupSorter,
} from "@ff-mern/ff-types";

const getBench = (team: Team, notBenched: Set<string>) =>
  team.rosteredPlayers.reduce((acc, player) => {
    if (!notBenched.has(player.fullName)) {
      acc.push(
        new FinalizedPlayer(
          player.fullName,
          player.position,
          player.team,
          "bench"
        )
      );
    }
    return acc;
  }, [] as FinalizedPlayer[]);

const getPlayersInLineup = (lineup: FinalizedLineup) => {
  return Object.keys(lineup).reduce((acc, pos) => {
    if (pos === "bench") {
      return acc;
    }
    lineup[pos as Position].forEach((player) => {
      if (player.fullName !== "") {
        acc.add(player.fullName);
      }
    });
    return acc;
  }, new Set<string>());
};

export const getWeeklyLineup = (
  week: number = 1,
  team?: Team,
  lineupSettings?: LineupSettings,
  lastScoredWeek = 0
) => {
  if (!lineupSettings || !team) {
    return {} as FinalizedLineup;
  }
  const saved = team.weekInfo[week].finalizedLineup;
  // A historical bench (even an empty one) belongs to that week's roster.
  if (week < lastScoredWeek && saved.bench) return saved;
  const teamLatestLineup = { ...saved };
  for (const pos of Object.keys(saved) as Position[])
    teamLatestLineup[pos] = [...saved[pos]];
  if (team.weekInfo[week].isSuperflex) {
    teamLatestLineup.bench = getBench(team, getPlayersInLineup(saved));
    return teamLatestLineup;
  }
  const notBenched = new Set<string>();
  const currentFinalizedLineup = (Object.keys(lineupSettings) as Position[])
    .sort(lineupSorter)
    .reduce((currLineup, pos) => {
      for (let i = 0; i < lineupSettings[pos]; i++) {
        if (pos in currLineup && i < currLineup[pos].length) {
          notBenched.add(currLineup[pos][i].fullName);
          continue;
        } else {
          if (!currLineup[pos]) {
            currLineup[pos] = [];
          }
          currLineup[pos].push(
            new FinalizedPlayer(
              "",
              pos.split("/")[0] as SinglePosition,
              "" as AbbreviatedNflTeam,
              pos
            )
          );
        }
      }
      if (pos in currLineup && currLineup[pos].length > lineupSettings[pos]) {
        while (currLineup[pos].length > lineupSettings[pos]) {
          currLineup[pos].pop();
        }
      }
      return currLineup;
    }, teamLatestLineup);
  currentFinalizedLineup["bench"] = getBench(team, notBenched);
  return currentFinalizedLineup;
};
