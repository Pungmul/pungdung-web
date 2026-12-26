import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PostDetailComponent } from "./index";
import { postQueries } from "../../../queries";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("./PostDetailComponent", () => ({ PostDetailComponent: () => null }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("저장 후에만 복원된 공개 본문을 한 번 갱신한다", async () => {
  const client = new QueryClient();
  const key = postQueries.detailKey(42);
  const result = {
    kind: "public" as const,
    content: {
      postId: 42, title: "제목", content: "이전 본문", author: "작성자",
      categoryId: 1, imageList: [], timeSincePostedText: "방금",
    },
  };
  const open = () => render(
    <QueryClientProvider client={client}>
      <PostDetailComponent postId={42} isGuest={false} result={result} />
    </QueryClientProvider>
  );
  client.setQueryData(key, result.content);
  open().unmount();
  expect(router.refresh).not.toHaveBeenCalled();
  await client.invalidateQueries({ queryKey: key, refetchType: "none" });
  open().unmount();
  open();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});
