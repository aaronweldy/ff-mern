import type { SimplifiedTeamInfo } from "@ff-mern/ff-types";
import { useQuery } from "react-query";
import { apiPublicGet } from "../../API/client";
import { queryKeys } from "./queryKeys";

export type Standing = SimplifiedTeamInfo & { logo: string; points: number[] };

export const useStandings = (id: string) =>
  useQuery(
    [...queryKeys.teams(id), "standings"],
    () => apiPublicGet<{ teams: Standing[] }>(`/api/v1/league/${id}/standings/`),
    { staleTime: 30_000 }
  );
