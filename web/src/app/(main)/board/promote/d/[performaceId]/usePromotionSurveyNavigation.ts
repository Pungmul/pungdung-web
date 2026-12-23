import { useEffect, useRef } from "react";

import { useQueryClient } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { useScreenRouter } from "@/shared/lib/useScreenRouter";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

import { promotionQueries } from "@/features/promotion/queries";

export function useOpenPromotionSurvey(id: string) {
  const router = useScreenRouter();
  const client = useQueryClient();
  const awaitingReturn = useRef(false);

  useEffect(() => {
    function refresh() {
      if (!awaitingReturn.current) return;
      awaitingReturn.current = false;
      void client.invalidateQueries({ queryKey: promotionQueries.upcomingList().queryKey });
      void client.invalidateQueries({ queryKey: promotionQueries.detail(id).queryKey });
    }
    window.addEventListener(APP_ACTIVE_EVENT, refresh);
    return () => window.removeEventListener(APP_ACTIVE_EVENT, refresh);
  }, [client, id]);

  return async () => {
    const native = getRuntimeEnvironment() === "webview";
    awaitingReturn.current = native;
    const result = await router.push(`/board/promote/d/${id}/survey${native ? "?from=detail" : ""}`);
    if (result !== "done") awaitingReturn.current = false;
  };
}

export function finishPromotionSurvey(router: ReturnType<typeof useScreenRouter>, id: string) {
  const target = `/board/promote/d/${id}`;
  if (getRuntimeEnvironment() === "webview" && new URLSearchParams(window.location.search).get("from") === "detail") {
    return router.back((web) => web.replace(target));
  }
  return router.replace(target);
}
