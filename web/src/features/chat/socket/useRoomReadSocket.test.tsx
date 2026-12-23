import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { authQueries } from "@/features/auth/queries";
import { useRoomReadSocket } from "./useRoomReadSocket";
import { READ_SIGN_PUBLISH_STABILIZE_MS } from "../constants/read-sign.constants";

const socket = vi.hoisted(() => ({ publish: vi.fn() }));
const reset = vi.hoisted(() => vi.fn());
vi.mock("@pungdung/worker-socket-bridge/react", async (original) => ({
  ...await original<typeof import("@pungdung/worker-socket-bridge/react")>(),
  useSocketManagerOptional: () => socket,
  useSocketConnection: () => true,
}));
vi.mock("../hooks/actions/chat-room-list/useApplyResetRoomUnreadCount", () => ({
  useApplyResetRoomUnreadCount: () => ({ applyResetRoomUnreadCount: reset }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  delete window.__pungdungActivation;
});

function room() {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  client.setQueryData([...authQueries.token().queryKey], { accessToken: "test" });
  return renderHook(() => useRoomReadSocket("a"), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(READ_SIGN_PUBLISH_STABILIZE_MS); });

it("다른 화면이 덮은 방은 문서가 보여도 읽지 않고 복귀 시 최신 메시지까지 한 번만 읽는다", async () => {
  window.__pungdungActivation = 1;
  const { result } = room();
  result.current.readSign({ upToMessageId: 10 });
  window.__pungdungActivation = 0;
  await flush();
  result.current.readSign({ upToMessageId: 11 });
  await flush();
  expect(socket.publish).not.toHaveBeenCalled();
  expect(reset).not.toHaveBeenCalled();

  window.__pungdungActivation = 3;
  window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
  await flush();
  expect(socket.publish).toHaveBeenCalledExactlyOnceWith("/pub/chat/read/a", {
    chatRoomUUID: "a", lastReadMessageId: 11,
  });
  expect(reset).toHaveBeenCalledOnce();
});

it("네이티브 활성 번호가 없는 일반 웹은 보이는 방에서 읽음을 전송한다", async () => {
  const { result } = room();
  result.current.readSign({ upToMessageId: 12 });
  await flush();
  expect(socket.publish).toHaveBeenCalledOnce();
});
