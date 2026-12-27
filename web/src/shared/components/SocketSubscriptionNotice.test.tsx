import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SocketSubscriptionNotice } from "./SocketSubscriptionNotice";

const socket = vi.hoisted(() => ({
  phase: "connected",
  topics: new Map<string, string>(),
  resyncTopics: vi.fn().mockResolvedValue(undefined),
  retryConnection: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@pungdung/worker-socket-bridge/react", () => ({
  useSocketManager: () => socket,
  useSocketConnectionState: () => ({ phase: socket.phase, isConnected: socket.phase === "connected" }),
  useSocketTopicsReady: (topics: string[]) => ({
    statuses: topics.map((topic) => ({ status: socket.topics.get(topic) ?? "idle" })),
  }),
}));

describe("SocketSubscriptionNotice", () => {
  beforeEach(() => {
    socket.phase = "connected";
    socket.topics.clear();
    socket.retryConnection.mockClear();
    socket.resyncTopics.mockClear();
  });
  afterEach(cleanup);

  it("바텀탭 알림 오류는 목록에서만 보여주고 구독이 복구되면 숨긴다", () => {
    const notification = "/sub/chat/notification/me";
    socket.topics.set(notification, "error");
    const { rerender } = render(<SocketSubscriptionNotice label="채팅방" topics={["/sub/chat/message/1"]} />);
    expect(screen.queryByRole("status")).toBeNull();
    const list = () => <SocketSubscriptionNotice label="채팅 목록" topics={[notification]} />;
    rerender(list());
    expect(screen.getByRole("status").textContent).toContain("채팅 목록");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(socket.resyncTopics).toHaveBeenCalledExactlyOnceWith([notification]);
    expect(socket.retryConnection).not.toHaveBeenCalled();
    socket.topics.set(notification, "subscribed");
    rerender(list());
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("활성 번개 구독 중 하나가 실패하면 표시하고 대기 중에는 숨긴다", () => {
    const whole = "/sub/lightning-meeting/search";
    const school = whole + "/school";
    socket.topics.set(whole, "subscribed");
    socket.topics.set(school, "pending");
    const notice = () => <SocketSubscriptionNotice topics={[whole, school]} label="번개 목록" floating />;
    const { rerender } = render(notice());
    expect(screen.queryByRole("status")).toBeNull();
    socket.topics.set(school, "error");
    rerender(notice());
    expect(screen.getByRole("status").textContent).toContain("번개 목록");
    socket.phase = "failed";
    rerender(<SocketSubscriptionNotice topics={[whole]} label="번개 목록" />);
    expect(screen.getByRole("status").textContent).toContain("번개 목록");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(socket.retryConnection).toHaveBeenCalledOnce();
    rerender(<SocketSubscriptionNotice topics={[]} label="번개 목록" />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("진입 전에 이미 연결이 실패해서 구독을 시작할 수 없는 경우도 안내한다", () => {
    socket.phase = "failed";
    render(<SocketSubscriptionNotice label="채팅방" topics={["/sub/chat/message/1"]} />);
    expect(screen.getByRole("status").textContent).toContain("채팅방");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(socket.retryConnection).toHaveBeenCalledOnce();
    expect(socket.resyncTopics).not.toHaveBeenCalled();
  });
});
