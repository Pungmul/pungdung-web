import { StrictMode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { Toast } from "@/shared/store";

import { PostLikeButton } from "./PostLikeButton";
import { usePostInteraction } from "../../hooks/view-model/usePostInteraction";
import { postQueries } from "../../queries";

const mocks = vi.hoisted(() => ({ view: vi.fn(), like: vi.fn(), login: vi.fn() }));
vi.mock("../../api/client/record-post-view.api", () => ({ recordPostView: mocks.view }));
vi.mock("../../api/client/like-post.api", () => ({ likePost: mocks.like }));
vi.mock("@/features/auth", () => ({
  useLoginRequiredConfirmAction: () => ({ requestLogin: mocks.login }),
}));
vi.mock("@/shared/hooks/useRefreshBoardChange", () => ({ useRefreshBoardChange: () => vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const initial = { postId: 7, isLiked: false, likedNum: 12, commentNum: 2, isWriter: false, viewCount: 9 };

function Actions({ guest }: { guest: boolean }) {
  const { interaction, isError } = usePostInteraction(7, true);
  if (!interaction) return isError ? "실패" : "대기";
  return <PostLikeButton {...interaction} isGuest={guest} />;
}

function setup(guest = false) {
  const client = new QueryClient();
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <Actions guest={guest} />
      </QueryClientProvider>
    </StrictMode>
  );
  return client;
}

it("StrictMode와 무효화에도 열람은 한 번만 기록하고 추천 실패 시 추천 필드만 복원한다", async () => {
  const toast = vi.spyOn(Toast, "show").mockImplementation(() => {});
  mocks.view.mockResolvedValueOnce(initial);
  let fail!: (error: Error) => void;
  mocks.like.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  const client = setup();
  const button = await screen.findByRole("button", { name: "게시글 추천 12" });
  await userEvent.click(button);
  await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
  expect(button).toBeDisabled();
  expect(button).toHaveTextContent("13");
  const key = postQueries.interactionKey(7);
  await act(async () => {
    client.setQueryData(key, { ...client.getQueryData<typeof initial>(key), commentNum: 5 });
    await client.invalidateQueries({ queryKey: key });
    fail(new Error("실패"));
  });
  await waitFor(() => expect(button).toHaveTextContent("12"));
  expect(client.getQueryData(key)).toEqual({ ...initial, commentNum: 5 });
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
  expect(mocks.view).toHaveBeenCalledTimes(1);
});

it("0이면 추천 문구를 표시하고 성공 응답의 수로 보정한다", async () => {
  mocks.view.mockResolvedValueOnce({ ...initial, likedNum: 0 });
  mocks.like.mockResolvedValueOnce({ postId: 7, liked: true, likedNum: 5 });
  setup();
  await userEvent.click(await screen.findByText("추천"));
  expect(await screen.findByText("5")).toBeInTheDocument();
  expect(mocks.like).toHaveBeenCalledTimes(1);
});

it("비회원에게 로그인만 요청한다", async () => {
  mocks.view.mockResolvedValueOnce(initial);
  setup(true);
  await userEvent.click(await screen.findByText("12"));
  expect(mocks.login).toHaveBeenCalledTimes(1);
  expect(mocks.like).not.toHaveBeenCalled();
});

it("열람 실패 시 자동 재시도하지 않는다", async () => {
  mocks.view.mockRejectedValueOnce(new Error("실패"));
  setup();
  expect(await screen.findByText("실패")).toBeInTheDocument();
  expect(mocks.view).toHaveBeenCalledTimes(1);
});
