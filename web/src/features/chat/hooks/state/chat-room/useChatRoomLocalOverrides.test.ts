import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useChatRoomLocalOverrides } from "./useChatRoomLocalOverrides";

const read = vi.hoisted(() => vi.fn());
vi.mock("../../../lib", () => ({
  getChatRoomLocalOverridesCache: read,
  subscribeChatRoomLocalOverridesCacheUpdated: () => () => {},
}));

it("다른 웹뷰에서 변경한 방 이름과 사진을 목록 복귀 시 다시 읽는다", async () => {
  const next = { roomName: "변경", profileImageUrl: "/new.jpg" };
  read.mockResolvedValueOnce({ overrides: { a: { roomName: "이전" } } })
    .mockResolvedValueOnce({ overrides: { a: next } });
  const { result, unmount } = renderHook(useChatRoomLocalOverrides);
  await waitFor(() => expect(result.current.a?.roomName).toBe("이전"));
  act(() => { window.dispatchEvent(new Event(APP_ACTIVE_EVENT)); });
  await waitFor(() => expect(result.current.a).toEqual(next));
  unmount();
  window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
  expect(read).toHaveBeenCalledTimes(2);
});
