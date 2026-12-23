import { QueryClient, InfiniteQueryObserver, focusManager, onlineManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { boardQueries } from "./board.query";

afterEach(() => {
  delete window.__pungdungActivation;
  delete window.__pungdungBoardCursor;
  delete window.__pungdungBoardRevision;
  vi.unstubAllGlobals();
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
});

describe.each(["포커스 복귀", "네트워크 복구"])("게시글 목록 %s 재조회", (event) => {
  it.each([
    ["스택 아래에서 다시 붙은 웹뷰", "Mobile PungdungApp", 0, 0, 0],
    ["변경 이력을 반영하는 웹뷰", "Mobile PungdungApp", 2, 1, 0],
    ["변경 처리가 끝난 활성 웹뷰", "Mobile PungdungApp", 2, 0, 1],
    ["일반 웹", "Mobile Safari", 0, 0, 1],
    ["PWA", "Mobile Safari", 0, 0, 1],
  ] as const)("%s에서 오래된 목록의 조회 횟수를 확인한다", async (label, userAgent, activation, revision, expected) => {
    vi.stubGlobal("navigator", { userAgent, standalone: label === "PWA" });
    window.__pungdungActivation = activation;
    window.__pungdungBoardCursor = 0;
    window.__pungdungBoardRevision = revision;
    const client = new QueryClient();
    const options = boardQueries.postList(1);
    const page = {
      list: [], total: 0, pageNum: 1, pageSize: 10, hotPost: null,
      isFirstPage: true, isLastPage: true, hasPreviousPage: false, hasNextPage: false,
    };
    const load = vi.fn(async () => page);
    if (event === "네트워크 복구") onlineManager.setOnline(false);
    else focusManager.setFocused(false);
    client.mount();
    const observer = new InfiniteQueryObserver(client, {
      ...options,
      initialData: { pageParams: [1], pages: [page] },
      initialDataUpdatedAt: 1,
      queryFn: load,
      refetchOnMount: false,
    });
    const stop = observer.subscribe(() => {});
    try {
      if (event === "네트워크 복구") onlineManager.setOnline(true);
      else focusManager.setFocused(true);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(load).toHaveBeenCalledTimes(expected);
    } finally {
      stop();
      client.unmount();
      client.clear();
    }
  });
});
