"use client";

import { useEffect } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { loadNearLightning } from "./lightning";
import { nearLightningQueryKey } from "../constant/near-lightning-query-key";

export function useNearLightningQuery() {
  const query = useSuspenseQuery({
    queryKey: nearLightningQueryKey,
    queryFn: loadNearLightning,
    retry: false,
    refetchOnMount: "always",
  });
  const { refetch } = query;
  useEffect(() => {
    const refresh = () => { void refetch(); };
    window.addEventListener(APP_ACTIVE_EVENT, refresh);
    return () => window.removeEventListener(APP_ACTIVE_EVENT, refresh);
  }, [refetch]);
  return query;
}
