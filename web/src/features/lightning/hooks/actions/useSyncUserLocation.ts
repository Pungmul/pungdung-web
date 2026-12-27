"use client";

import { useEffect } from "react";

import { useQuery } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { clubQueries } from "@/features/club";
import { hydrateResolvedLocation, resolveSchoolNameFromGroupName } from "@/features/location";
import { myPageQueries } from "@/features/my-page";

import { useLocationConsent } from "@/features/location/consent/consent";

export const useSyncUserLocation = () => {
  const member = useQuery(myPageQueries.info());
  const clubs = useQuery(clubQueries.list());
  const ready = member.isFetched && clubs.isFetched;
  const school = resolveSchoolNameFromGroupName(member.data?.groupName, clubs.data ?? []);
  const agreed = useLocationConsent((state) => state.agreed);
  const paused = useLocationConsent((state) => state.paused);

  useEffect(() => {
    if (!ready) return;
    const sync = () => {
      void hydrateResolvedLocation(school).catch((error) => console.error("위치 복원 실패", error));
    };
    sync();
    window.addEventListener(APP_ACTIVE_EVENT, sync);
    return () => window.removeEventListener(APP_ACTIVE_EVENT, sync);
  }, [ready, school, agreed, paused]);
};
