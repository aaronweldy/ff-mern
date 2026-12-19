import {
  LineupSettings,
  QuicksetLineupType,
  SingleTeamResponse,
  Team,
  UpdateAllTeamsResponse,
} from "@ff-mern/ff-types";
import { useMutation, useQueryClient } from "react-query";
import { apiPost } from "../../API/client";
import { queryKeys } from "./queryKeys";

export type QuicksetAllTeamsRequest = {
  type: QuicksetLineupType;
};

export const useUpdateAllTeamsMutation = (
  leagueId: string,
  teams: Team[],
  week: number,
  lineupSettings?: LineupSettings
) => {
  const queryClient = useQueryClient();
  return useMutation<UpdateAllTeamsResponse, Error, QuicksetAllTeamsRequest>(
    async (info) => {
      return {
        teams: await Promise.all<Team>(
          teams.map(async (team) => {
            const { team: updated } = await apiPost<SingleTeamResponse>(
              `/api/v1/team/setLineupFromProjection/`,
              {
                team,
                week: week.toString(),
                type: info.type,
                lineupSettings,
                isAdmin: true,
              }
            );
            return updated;
          })
        ),
      };
    },
    {
      onSuccess: (data) => {
        data.teams.forEach((team) => {
          queryClient.setQueryData(queryKeys.team(team.id), { team });
          queryClient.invalidateQueries(queryKeys.team(team.id));
        });
        queryClient.setQueryData(queryKeys.teams(leagueId), {
          teams: data.teams,
        });
        queryClient.invalidateQueries(queryKeys.teams(leagueId));
        queryClient.invalidateQueries(queryKeys.allTeams());
      },
    }
  );
};
