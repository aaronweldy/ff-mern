import type { PlayerScoresResponse } from "@ff-mern/ff-types";
import { useQuery } from "react-query";
import { apiPost } from "../../API/client";
import { queryKeys } from "./queryKeys";

type ScoresOnlyResponse = Pick<PlayerScoresResponse, "players">;

const fetchPlayerScores = (leagueId: string, week: number) =>
  apiPost<ScoresOnlyResponse>(`/api/v1/league/${leagueId}/playerScores/`, {
    week,
    scoresOnly: true,
  });

export const usePlayerScores = (
  leagueId: string,
  week: number,
  enabled = true
) => useQuery<ScoresOnlyResponse, Error>(
  queryKeys.playerScores(leagueId, week),
  () => fetchPlayerScores(leagueId, week),
  {
    enabled: enabled && !!leagueId && Number.isInteger(week) && week >= 1,
    staleTime: 30_000,
  }
);
