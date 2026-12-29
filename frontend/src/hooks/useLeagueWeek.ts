import { useState } from "react";
import { useLeague } from "./query/useLeague";

export const useLeagueWeek = (id: string) => {
  const { league, isLoading: leagueLoading } = useLeague(id);
  const defaultWeek = league?.lastScoredWeek || 1;
  const [selection, select] = useState<{
    id: string;
    defaultWeek: number;
    week: number;
  }>();
  // Resolve the default during render so consumers never fetch a provisional week.
  const week = selection?.id === id && selection.defaultWeek === defaultWeek
    ? selection.week
    : defaultWeek;
  const setWeek = (week: number) => select({ id, defaultWeek, week });
  return { league, leagueLoading, week, setWeek };
};
