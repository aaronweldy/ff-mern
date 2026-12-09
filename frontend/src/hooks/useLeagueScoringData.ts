import { withRosterScoreAliases } from "@ff-mern/ff-types";
import { useEffect, useMemo, useState } from "react";
import { useLeague } from "./query/useLeague";
import { useNflDefenseStats } from "./query/useNflDefenseStats";
import { useNflSchedule } from "./query/useNflSchedule";
import { usePlayerScores } from "./query/usePlayerScores";
import { useTeams } from "./query/useTeams";

export const useLeagueScoringData = (id: string) => {
  const { league, isLoading: leagueLoading } = useLeague(id);
  const { teams, setTeams, query: teamsQuery } = useTeams(id);
  const [week, setWeek] = useState<number>(1);
  const { data: scores, isLoading: scoresLoading } = usePlayerScores(id, week);
  const playerData = useMemo(() => {
    if (!scores) return undefined;
    return { players: withRosterScoreAliases(scores.players, teams, week) };
  }, [scores, teams, week]);
  const nflScheduleQuery = useNflSchedule();
  const defenseStatsQuery = useNflDefenseStats(id, league?.scoringSettings);
  useEffect(() => {
    if (league?.lastScoredWeek !== undefined) {
      setWeek(league.lastScoredWeek || 1);
    }
  }, [league?.lastScoredWeek]);

  const isLoading = useMemo(() => {
    return (
      leagueLoading ||
      teamsQuery.isLoading ||
      scoresLoading ||
      nflScheduleQuery.isLoading ||
      defenseStatsQuery.isLoading
    );
  }, [
    leagueLoading,
    teamsQuery.isLoading,
    scoresLoading,
    nflScheduleQuery,
    defenseStatsQuery,
  ]);

  return {
    league,
    teams,
    setTeams,
    playerData,
    week,
    setWeek,
    isLoading,
    nflScheduleQuery,
    defenseStatsQuery,
    teamsLoading: teamsQuery.isLoading,
    leagueLoading,
  };
};
