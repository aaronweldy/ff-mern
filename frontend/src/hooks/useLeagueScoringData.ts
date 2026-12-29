import { useTeams } from "./query/useTeams";
import { useLeagueWeek } from "./useLeagueWeek";

export const useLeagueScoringData = (id: string) => {
  const leagueWeek = useLeagueWeek(id);
  const { teams, setTeams } = useTeams(id);
  return { ...leagueWeek, teams, setTeams };
};
