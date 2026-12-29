import { Team } from "@ff-mern/ff-types";
import { useQuery } from "react-query";
import { apiPublicGet } from "../../API/client";
import { queryKeys } from "./queryKeys";

type UserTeamsResponse = {
  teams: Pick<Team, "id" | "league" | "leagueName" | "leagueLogo" | "logo" | "name" | "isCommissioner">[];
};

const fetchUserTeams = (userId: string) =>
  apiPublicGet<UserTeamsResponse>(`/api/v1/user/${userId}/leagues/?summary=true`);

export const useTeamsByUser = (userId?: string) => {
  return useQuery<UserTeamsResponse, Error>(
    queryKeys.teamsForUser(userId),
    () => fetchUserTeams(userId!),
    {
      enabled: !!userId,
    }
  );
};
