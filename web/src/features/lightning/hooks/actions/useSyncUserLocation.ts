"use client";

import { useEffect, useRef } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { clubQueries } from "@/features/club";
import {
  type FetchUserLocationResponse,
  hasGrantedGeolocationPermission,
  hydrateResolvedLocation,
  isFiniteLatLng,
  locationQueryKeys,
  resolveGpsPosition,
  resolveSchoolNameFromGroupName,
  syncResolvedLocationToServer,
  useUserLocation,
} from "@/features/location";
import { myPageQueries } from "@/features/my-page";

import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

export const useSyncUserLocation = () => {
  const queryClient = useQueryClient();
  const earlyGps = useRef<{ activation: number; result: Promise<boolean> } | null>(null);
  const myInfoQuery = useQuery(myPageQueries.info());
  const clubListQuery = useQuery(clubQueries.list());
  const { isSuccess, isFetching, isPending } = useUserLocation();
  const fallbackReady = myInfoQuery.isFetched && clubListQuery.isFetched;
  const schoolKeyword = resolveSchoolNameFromGroupName(
    myInfoQuery.data?.groupName,
    clubListQuery.data ?? []
  );

  useEffect(() => {
    const waiting = !fallbackReady || isPending || isFetching;
    const inApp = getRuntimeEnvironment() === "webview";
    if (waiting && !inApp) return;

    const queryKey = locationQueryKeys.user();
    let disposed = false;
    async function syncLocation() {
      const activation = window.__pungdungActivation;
      // 사전 로딩된 탭은 실제로 보일 때부터 위치를 조회한다.
      if (activation === 0) return;
      // 지도 표시는 GPS만 필요하고, 대체 위치와 저장 여부는 서버 응답이 필요하다.
      if (waiting) {
        if (activation && earlyGps.current?.activation !== activation) {
          earlyGps.current = { activation, result: resolveGpsPosition() };
        }
        return;
      }
      try {
        if (!isSuccess && !inApp) {
          const granted = await hasGrantedGeolocationPermission();
          if (!granted || disposed) return;
        }
        const cached = queryClient.getQueryData<FetchUserLocationResponse>(queryKey);
        const serverLocation = isFiniteLatLng(cached) ? cached : null;
        const early = earlyGps.current;
        earlyGps.current = null;
        const pendingGps = early && early.activation === activation ? early.result : undefined;
        const hasGps = await hydrateResolvedLocation(schoolKeyword, serverLocation, pendingGps);
        if (disposed || !hasGps || !isSuccess || activation !== window.__pungdungActivation) return;
        await syncResolvedLocationToServer(serverLocation, (position) => {
          queryClient.setQueryData<FetchUserLocationResponse>(queryKey, (previous) =>
            previous === undefined ? undefined : { ...previous, ...position }
          );
        });
      } catch (error) {
        console.error("위치 동기화 실패:", error);
      }
    }

    void syncLocation();
    window.addEventListener(APP_ACTIVE_EVENT, syncLocation);
    return () => {
      disposed = true;
      window.removeEventListener(APP_ACTIVE_EVENT, syncLocation);
    };
  }, [
    fallbackReady,
    queryClient,
    schoolKeyword,
    isPending,
    isSuccess,
    isFetching,
  ]);

};
