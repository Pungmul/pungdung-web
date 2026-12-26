import { type ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { usePostDetailPageViewModel } from "./usePostDetailPageViewModel";
import { PostDeletedError } from "../../api/client/post-deleted-error";

const fetchPost = vi.hoisted(() => vi.fn());
vi.mock("./usePostInteraction", () => ({
  usePostInteraction: () => ({ interaction: undefined, isError: false }),
}));
vi.mock("../../queries", () => ({
  postQueries: {
    detail: (id: number) => ({ queryKey: ["post", id], queryFn: fetchPost }),
  },
}));
vi.mock("@/features/board", () => ({
  boardQueries: { list: () => ({ queryKey: ["boards"], queryFn: async () => [] }) },
}));

afterEach(() => {
  cleanup();
  fetchPost.mockReset();
});

function renderDetail(cached = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (cached) client.setQueryData(["post", 44], { title: "기존 게시글" });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => usePostDetailPageViewModel(44), { wrapper });
  return { result, client };
}

it("첫 조회가 실패한 뒤에만 오류를 표시하고 재시도가 성공하면 해제한다", async () => {
  fetchPost.mockRejectedValueOnce(new Error("조회 실패")).mockResolvedValueOnce({ title: "게시글" });
  const { result } = renderDetail();
  expect(result.current.hasLoadError).toBe(false);
  await waitFor(() => expect(result.current.hasLoadError).toBe(true));
  await result.current.retryPost();
  await waitFor(() => expect(result.current.post?.title).toBe("게시글"));
  expect(result.current.hasLoadError).toBe(false);
});

it("삭제된 글에는 일반 조회 실패 알럿을 띄우지 않는다", async () => {
  fetchPost.mockRejectedValueOnce(new PostDeletedError(44));
  const { result } = renderDetail();
  await waitFor(() => expect(result.current.isDeletedPostError).toBe(true));
  expect(result.current.hasLoadError).toBe(false);
});

it("이미 읽던 글의 재조회가 실패하면 이전 본문을 유지한다", async () => {
  fetchPost.mockRejectedValueOnce(new Error("재조회 실패"));
  const { result, client } = renderDetail(true);
  await waitFor(() => expect(client.getQueryState(["post", 44])?.status).toBe("error"));
  expect(result.current.post?.title).toBe("기존 게시글");
  expect(result.current.hasLoadError).toBe(false);
});
