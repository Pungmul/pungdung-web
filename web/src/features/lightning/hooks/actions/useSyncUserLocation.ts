"use client";

import { useEffect } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { clubQueries } from "@/features/club";
import {
  hydrateResolvedLocation,
  isFiniteLatLng,
  locationQueryKeys,
  resolveSchoolNameFromGroupName,
  syncResolvedLocationToServer,
  useUserLocation,
} from "@/features/location";
import { myPageQueries } from "@/features/my-page";

export const useSyncUserLocation = () => {
  const queryClient = useQueryClient();
  const myInfoQuery = useQuery(myPageQueries.info());
  const clubListQuery = useQuery(clubQueries.list());
  const { data: serverUserLocation, isSuccess, isFetching, isPending } = useUserLocation();
  const fallbackReady = myInfoQuery.isFetched && clubListQuery.isFetched;
  const schoolKeyword = resolveSchoolNameFromGroupName(
    myInfoQuery.data?.groupName,
    clubListQuery.data ?? []
  );

  useEffect(() => {
    if (!fallbackReady || isPending || isFetching) {
      return;
    }

    const serverLocation = isFiniteLatLng(serverUserLocation) ? serverUserLocation : null;
    async function syncLocation() {
      const activation = window.__pungdungActivation;
      // 사전 로딩된 탭은 실제로 보일 때부터 위치를 조회한다.
      if (activation === 0) return;
      try {
        const hasGps = await hydrateResolvedLocation(schoolKeyword, serverLocation);
        if (!hasGps || !isSuccess || activation !== window.__pungdungActivation) return;
        const result = await syncResolvedLocationToServer(serverLocation);
        if (result === "written") {
          void queryClient.invalidateQueries({ queryKey: locationQueryKeys.user(), refetchType: "none" });
        }
      } catch (error) {
        console.error("위치 동기화 실패:", error);
      }
    }

    void syncLocation();
    window.addEventListener(APP_ACTIVE_EVENT, syncLocation);
    return () => window.removeEventListener(APP_ACTIVE_EVENT, syncLocation);
  }, [
    fallbackReady,
    queryClient,
    schoolKeyword,
    isPending,
    isSuccess,
    isFetching,
    serverUserLocation,
  ]);

};
