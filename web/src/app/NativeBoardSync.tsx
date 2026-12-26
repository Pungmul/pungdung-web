"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { matchQuery, type Query, type QueryKey } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT, type BoardChange } from "@pungdung/bridge-contract";

import { getQueryClient } from "@/core/config/queryClient";

import { BOARD_SYNC_FALLBACK_KEY, readBoardRecheck } from "@/shared/lib/boardSyncFallback";
import { readNativeBoardChanges } from "@/shared/lib/native-app-info";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

import { boardQueries } from "@/features/board/queries";
import { commentQueries } from "@/features/comment/queries";
import { postQueries } from "@/features/post/queries";

function affectedKeys(changes: BoardChange[] | null): QueryKey[] {
  const keys: QueryKey[] = [];
  if (!changes || changes.some(({ kind }) => kind !== "commentLiked")) {
    keys.push(
      boardQueries.postLists(), boardQueries.searchPostLists(), boardQueries.hotPosts(),
      boardQueries.myPosts(), boardQueries.myComments(), postQueries.lists()
    );
  }
  if (!changes) return [...keys, postQueries.details(), commentQueries.lists()];
  for (const { postId, kind } of changes) {
    if (kind !== "commentLiked") keys.push(postQueries.detailKey(postId));
    if (kind === "comment" || kind === "commentLiked" || kind === "deleted") {
      keys.push(commentQueries.listKey(postId));
    }
  }
  return keys;
}

export function NativeBoardSync() {
  const router = useRouter();
  useEffect(() => {
    if (getRuntimeEnvironment() !== "webview") return;
    const client = getQueryClient();
    let checked = readBoardRecheck();
    let pending: number | undefined;
    let disposed = false;

    async function sync(resume: boolean) {
      const activation = window.__pungdungActivation;
      if (!activation || pending === activation || navigator.onLine === false) return;
      // 편집 중에는 상세 재조회로 작성 중인 폼을 초기화하지 않는다.
      if (window.location.pathname === "/board/p") return;
      const from = window.__pungdungBoardCursor;
      const to = window.__pungdungBoardRevision;
      const legacy = from === undefined || to === undefined;
      const marker = readBoardRecheck();
      const recheck = marker !== checked || (resume && marker === undefined);
      if (!recheck && (legacy ? !resume : from === to)) return;
      pending = activation;
      try {
        const changes = legacy || recheck ? null : await readNativeBoardChanges(activation, from);
        if (disposed || activation !== window.__pungdungActivation) return;
        const detail = /^\/board\/d\/(\d+)$/.exec(window.location.pathname);
        if (detail && (!changes || changes.some(({ postId, kind }) =>
          postId === Number(detail[1]) && (kind === "updated" || kind === "deleted")
        ))) {
          router.refresh();
        }
        const keys = affectedKeys(changes);
        const filters = {
          predicate: (query: Query) =>
            keys.some((queryKey) => matchQuery({ queryKey }, query)),
        };
        // 데이터가 아직 없는 최초 요청도 변경 전 응답을 재사용하지 않도록 취소한다.
        await client.cancelQueries(filters);
        if (disposed || activation !== window.__pungdungActivation) return;
        await client.invalidateQueries(filters, { throwOnError: true });
        if (client.getQueryCache().findAll({ ...filters, type: "active", fetchStatus: "paused" }).length) return;
        if (disposed || activation !== window.__pungdungActivation) return;
        checked = marker;
        if (!legacy && window.__pungdungBoardCursor === from) {
          window.__pungdungBoardCursor = to;
        }
      } catch {
        // 실패한 번호를 남겨 다음 활성화나 네트워크 복구 시 다시 확인한다.
      } finally {
        if (pending === activation) {
          pending = undefined;
          if (!disposed && marker !== readBoardRecheck()) void sync(false);
        }
      }
    }

    const activate = (event: Event) => void sync(event instanceof CustomEvent && event.detail === true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === BOARD_SYNC_FALLBACK_KEY) void sync(false);
    };
    const reconnect = () => void sync(true);
    void sync(false);
    window.addEventListener(APP_ACTIVE_EVENT, activate);
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", reconnect);
    return () => {
      disposed = true;
      window.removeEventListener(APP_ACTIVE_EVENT, activate);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", reconnect);
    };
  }, [router]);

  return null;
}
