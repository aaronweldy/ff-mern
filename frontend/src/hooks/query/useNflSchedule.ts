import { NFLSchedule } from "@ff-mern/ff-types";
import { useQuery } from "react-query";
import { apiPublicGet } from "../../API/client";
import { queryKeys } from "./queryKeys";

const fetchSchedule = () =>
  apiPublicGet<NFLSchedule>("/api/v1/nflData/nflSchedule/");

export const useNflSchedule = () => {
  return useQuery<NFLSchedule, Error>(queryKeys.nflSchedule(), fetchSchedule);
};
