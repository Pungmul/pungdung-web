"use client";

import { useEffect, useRef, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT, type BoardLayouts, THEME_EVENT } from "@pungdung/bridge-contract";

import { type BoardSummary, HotPostBannerSkeleton } from "@/features/board";
import { PostBoxSkeleton } from "@/features/post";
import { UpcomingPerformanceItemSkeleton } from "@/features/promotion";

import { getBoardLayoutSender } from "@/shared/lib/native-app-info";
import { getAppTheme } from "@/shared/lib/theme-preference";

import { boardLayouts, loadBoardCategories, measureSkeleton, templateIndex } from "./prepare-board-layouts";
import { PromotionListSkeleton } from "../PromotionListSkeleton";

type Props = { boards: BoardSummary[]; isGuest: boolean };

export function NativeBoardLayouts({ boards, isGuest }: Props) {
  const client = useQueryClient();
  const root = useRef<HTMLDivElement>(null);
  const [activation, setActivation] = useState<number>();

  useEffect(() => {
    const prepare = () => setActivation(window.__pungdungActivation);
    prepare();
    window.addEventListener(APP_ACTIVE_EVENT, prepare);
    return () => window.removeEventListener(APP_ACTIVE_EVENT, prepare);
  }, []);

  useEffect(() => {
    if (!activation || !root.current) return;
    const element = root.current;
    const id = activation;
    let cancelled = false;
    const stopped = () => cancelled || window.__pungdungActivation !== activation;
    const layouts = boardLayouts(boards, isGuest);
    const sender = getBoardLayoutSender();

    let frame = 0;
    let prepared: BoardLayouts | undefined;

    async function publish() {
      const send = await sender;
      if (!send || stopped()) return;
      if (!prepared) {
        element.hidden = false;
        try {
          prepared = {
            width: element.clientWidth,
            dark: getAppTheme()?.effectiveTheme === "dark",
            templates: Array.from(element.children, measureSkeleton),
            boards: layouts,
          };
        } finally {
          element.hidden = true;
        }
      }
      await send(id, prepared);
    }

    function schedule() {
      if (frame || stopped()) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        void publish().catch(() => {});
      });
    }

    const refresh = () => {
      prepared = undefined;
      schedule();
    };
    void sender.then(send => {
      if (!send || stopped()) return;
      schedule();
      return loadBoardCategories(client, layouts, stopped, schedule);
    }).catch(() => {});
    window.addEventListener("resize", refresh);
    window.addEventListener(THEME_EVENT, refresh);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", refresh);
      window.removeEventListener(THEME_EVENT, refresh);
    };
  }, [activation, boards, client, isGuest]);

  if (!activation) return null;
  const templates = [
    <div key={templateIndex.board}><HotPostBannerSkeleton /><PostBoxSkeleton length={8} /></div>,
    <div key={templateIndex.posts}><PostBoxSkeleton length={8} /></div>,
    <div key={templateIndex.promotions} className="pt-4"><PromotionListSkeleton /></div>,
    <div key={templateIndex.upcoming}><UpcomingPerformanceItemSkeleton length={8} /></div>,
  ];
  return (
    <div ref={root} hidden inert aria-hidden style={{ position: "fixed", inset: 0, visibility: "hidden", overflow: "hidden" }}>
      {templates}
    </div>
  );
}
