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
  const { isSuccess, isFetching, isPending, refetch, dataUpdatedAt, errorUpdatedAt } = useUserLocation();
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
    async function syncLocation(event?: Event) {
      const activation = window.__pungdungActivation;
      // 사전 로딩된 탭은 실제로 보일 때부터 위치를 조회한다.
      if (activation === 0) return;
      // 홈 웹뷰가 위치를 저장해도 미리 열린 번개 탭의 빈 캐시는 바뀌지 않는다.
      const refresh = event && inApp && !isFiniteLatLng(queryClient.getQueryData(queryKey));
      if (waiting || refresh) {
        if (activation && earlyGps.current?.activation !== activation) {
          earlyGps.current = { activation, result: resolveGpsPosition() };
        }
        if (refresh) void refetch({ cancelRefetch: false });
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
          const cachedLocation = queryClient.getQueryState<FetchUserLocationResponse>(queryKey);
          if (cachedLocation?.data === undefined) return;
          // 저장 결과로 좌표만 보정한다. 조회 시각을 바꾸면 GPS 동기화가 다시 시작된다.
          queryClient.setQueryData(queryKey, { ...cachedLocation.data, ...position }, {
            updatedAt: cachedLocation.dataUpdatedAt,
          });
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
    refetch,
    dataUpdatedAt,
    errorUpdatedAt,
    isPending,
    isSuccess,
    isFetching,
  ]);

};
