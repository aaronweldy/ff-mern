import {
  FinalizedLineup,
  QuicksetRequest,
  SingleTeamResponse,
  Team,
} from "@ff-mern/ff-types";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "react-query";
import { apiPublicGet, apiPost, apiPut } from "../../API/client";
import { queryKeys } from "./queryKeys";

const fetchSingleTeam = (teamId?: string) =>
  apiPublicGet<SingleTeamResponse>(`/api/v1/team/${teamId}/`);

export const useSingleTeam = (teamId?: string, commissionerMode = false) => {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { data, isLoading, isSuccess } = useQuery<SingleTeamResponse, Error>(
    queryKeys.team(teamId),
    () => fetchSingleTeam(teamId),
    {
      enabled: !!teamId,
      staleTime: 10_000,
    }
  );
  const team = data?.team;
  // Optimistic-UI helper (local edits before mutate). Reads use `team`.
  const setTeam = (
    update: Team | undefined | ((prev: Team | undefined) => Team | undefined)
  ) => {
    queryClient.setQueryData<SingleTeamResponse | undefined>(
      queryKeys.team(teamId),
      (prev) => {
        const next =
          typeof update === "function"
            ? (update as (p: Team | undefined) => Team | undefined)(prev?.team)
            : update;
        if (next === undefined) return prev;
        return { team: next };
      }
    );
  };
  const updateTeamMutation = useMutation<
    SingleTeamResponse,
    Error,
    {
      team: Team;
      isAdmin?: boolean;
      editWeek?: number;
      original?: FinalizedLineup;
    }
  >(
    async (change) =>
      apiPut<SingleTeamResponse>(`/api/v1/team/updateSingleTeam/`, {
        ...change,
      }),
    {
      onSuccess: (response) => {
        setErrorMessage(null);
        queryClient.setQueryData(queryKeys.team(response.team.id), {
          team: response.team,
        });
        queryClient.invalidateQueries(queryKeys.team(response.team.id));
        queryClient.invalidateQueries(queryKeys.allTeams());
        queryClient.invalidateQueries(queryKeys.teams(response.team.league));
      },
      onError: (error) => {
        queryClient.invalidateQueries(queryKeys.team(teamId));
        setErrorMessage(`Failed to update team: ${error.message}`);
      },
    }
  );
  const setHighestProjectedLineupMutation = useMutation<
    SingleTeamResponse,
    Error,
    QuicksetRequest
  >(
    async (info) =>
      apiPost<SingleTeamResponse>(`/api/v1/team/setLineupFromProjection/`, {
        team,
        week: info.week,
        type: info.type,
        lineupSettings: info.lineupSettings,
        isAdmin: commissionerMode,
      }),
    {
      onSuccess: (response) => {
        setErrorMessage(null);
        queryClient.setQueryData(queryKeys.team(response.team.id), {
          team: response.team,
        });
        queryClient.invalidateQueries(queryKeys.team(response.team.id));
        queryClient.invalidateQueries(queryKeys.allTeams());
        queryClient.invalidateQueries(queryKeys.teams(response.team.league));
      },
    }
  );
  return {
    team,
    setTeam,
    isLoading,
    isSuccess,
    updateTeamMutation,
    setHighestProjectedLineupMutation,
    errorMessage,
    setErrorMessage,
  };
};
