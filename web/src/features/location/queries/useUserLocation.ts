import { useQuery } from "@tanstack/react-query";

import { fetchUserLocation } from "../api/client";
import { locationQueryKeys } from "../constant/queryKeys";
import { isFiniteLatLng } from "../lib/is-finite-lat-lng";

export const useUserLocation = () => {
  return useQuery({
    queryKey: locationQueryKeys.user(),
    queryFn: fetchUserLocation,
    enabled: () => typeof window === "undefined" || window.__pungdungActivation !== 0,
    staleTime: ({ state }) =>
      typeof window !== "undefined" && window.__pungdungActivation && !isFiniteLatLng(state.data)
        ? 0
        : 1000 * 60 * 5,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
};
