import { useQuery } from "@tanstack/react-query";

import { fetchUserLocation } from "../api/client";
import { locationQueryKeys } from "../constant/queryKeys";

export const useUserLocation = () => {
  return useQuery({
    queryKey: locationQueryKeys.user(),
    queryFn: fetchUserLocation,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
};
