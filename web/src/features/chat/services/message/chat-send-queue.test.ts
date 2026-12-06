import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendText: vi.fn(),
  sendImage: vi.fn(),
  save: vi.fn(),
  reportDelay: vi.fn(),
  records: new Map<string, unknown>(),
}));
vi.mock("../../api", () => ({ sendTextMessage: mocks.sendText, sendImageMessage: mocks.sendImage }));
vi.mock("../../lib/indexed-db/open-chat-cache-db", () => ({
  flushChatCacheWrites: vi.fn().mockResolvedValue(undefined),
  withChatCacheStore: async (_mode: unknown, operation: (store: unknown) => { result: unknown }) => {
    const store = {
      put: (value: { key: string }) => { mocks.records.set(value.key, value); return { result: value.key }; },
      get: (key: string) => ({ result: mocks.records.get(key) }),
      delete: (key: string) => { mocks.records.delete(key); return { result: undefined }; },
    };
    return operation(store).result;
  },
}));
vi.mock("./pending-image-storage", () => ({
  savePendingQueue: (value: { key: string }, removed: string[], existing: ReadonlySet<string>) => mocks.save(value, removed, existing),
  loadPendingQueue: async (key: string) => mocks.records.get(key),
}));
vi.mock("@/core/config/report-app-error/report-chat-message-match-delay", () => ({ reportChatMessageMatchDelay: mocks.reportDelay }));
vi.mock("@/shared/store", () => ({ Toast: { show: vi.fn() } }));

import { chatSendQueue } from "./chat-send-queue";

const settle = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };

describe("chatSendQueue", () => {
  beforeEach(() => {
    chatSendQueue.connected();
    mocks.records.clear();
    mocks.sendText.mockReset();
    mocks.sendImage.mockReset();
    mocks.reportDelay.mockReset();
    mocks.save.mockReset();
    mocks.save.mockImplementation(async (value: { key: string; items: { message: { id: string | number } }[] }, removed: string[] = [], existing: ReadonlySet<string> = new Set()) => {
      const old = mocks.records.get(value.key) as typeof value | undefined;
      const items = new Map((old?.items ?? []).map((item) => [String(item.message.id), item]));
      for (const item of value.items) if (!existing.has(String(item.message.id)) || items.has(String(item.message.id))) items.set(String(item.message.id), item);
      for (const id of removed) items.delete(id);
      mocks.records.set(value.key, { ...value, items: [...items.values()] });
    });
  });
  afterEach(() => vi.useRealTimers());

  it("두 탭에서 각각 실패한 메시지를 저장해도 모두 복원한다", async () => {
    const username = "two-tabs-user";
    const roomId = "two-tabs-room";
    await chatSendQueue.enter(username, roomId);
    vi.resetModules();
    const second = (await import("./chat-send-queue")).chatSendQueue;
    await second.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, false, true);
    second.setReady(username, roomId, false, true);
    chatSendQueue.text(username, roomId, "first tab");
    await settle();
    second.text(username, roomId, "second tab");
    await settle();
    vi.resetModules();
    const reopened = (await import("./chat-send-queue")).chatSendQueue;
    await reopened.enter(username, roomId);
    expect(reopened.snapshot(username, roomId).map((item) => item.content).sort()).toEqual(["first tab", "second tab"]);
  });

  it("새 메시지와 삭제한 ID만 각각 저장한다", async () => {
    const username = "incremental-user";
    const roomId = "incremental-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, false, true);
    chatSendQueue.text(username, roomId, "first");
    await settle();
    mocks.save.mockClear();
    chatSendQueue.text(username, roomId, "second");
    await settle();
    expect(mocks.save.mock.calls.at(-1)?.[0].items.map((item: { message: { content: string } }) => item.message.content)).toEqual(["second"]);
    const first = chatSendQueue.snapshot(username, roomId).find((item) => item.content === "first");
    if (!first) throw new Error("missing first message");
    mocks.save.mockClear();
    chatSendQueue.remove(username, roomId, first.id);
    await settle();
    expect(mocks.save.mock.calls.at(-1)?.[0].items).toEqual([]);
    expect(mocks.save.mock.calls.at(-1)?.[1]).toEqual([String(first.id)]);
  });

  it("다른 탭에서 지운 메시지를 기존 목록 저장으로 되살리지 않는다", async () => {
    const username = "stale-delete-user";
    const roomId = "stale-delete-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, false, true);
    chatSendQueue.text(username, roomId, "first");
    chatSendQueue.text(username, roomId, "second");
    await settle();
    vi.resetModules();
    const secondTab = (await import("./chat-send-queue")).chatSendQueue;
    await secondTab.enter(username, roomId);
    await settle();
    const first = chatSendQueue.snapshot(username, roomId).find((item) => item.content === "first");
    const second = secondTab.snapshot(username, roomId).find((item) => item.content === "second");
    if (!first || !second) throw new Error("missing messages");
    chatSendQueue.remove(username, roomId, first.id);
    await settle();
    secondTab.remove(username, roomId, second.id);
    await settle();
    vi.resetModules();
    const reopened = (await import("./chat-send-queue")).chatSendQueue;
    await reopened.enter(username, roomId);
    expect(reopened.snapshot(username, roomId)).toEqual([]);
  });

  it("열린 방의 실패 사진 묶음을 새로고침 후 복원하고 삭제를 저장한다", async () => {
    const username = "reload-image-user";
    const roomId = "reload-image-room";
    const files = [new File(["a"], "a.png"), new File(["b"], "b.png"), new File(["c"], "c.png")];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => `blob:${(blob as File).name}`);
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, false, true);
    chatSendQueue.image(username, roomId, files as unknown as FileList);
    await settle();

    vi.resetModules();
    const fresh = (await import("./chat-send-queue")).chatSendQueue;
    await fresh.enter(username, roomId);
    await settle();
    const restored = fresh.snapshot(username, roomId)[0];
    expect(restored?.state).toBe("failed");
    expect(restored?.imageUrlList).toEqual(["blob:a.png", "blob:b.png", "blob:c.png"]);
    expect(mocks.records.has(`pending:${username}:${roomId}`)).toBe(true);
    if (!restored) throw new Error("missing restored message");
    fresh.remove(username, roomId, restored.id);
    await settle();
    expect((mocks.records.get(`pending:${username}:${roomId}`) as { items: unknown[] }).items).toEqual([]);
    vi.restoreAllMocks();
  });

  it("로그아웃은 진행 중 전송을 끊고 늦은 응답이 큐에 다시 저장되지 않게 한다", async () => {
    let finishSend = () => {};
    let signal: AbortSignal | undefined;
    mocks.sendText.mockImplementation((_room: string, _body: unknown, requestSignal: AbortSignal) => {
      signal = requestSignal;
      return new Promise<void>((resolve) => { finishSend = resolve; });
    });
    await chatSendQueue.enter("logout-user", "logout-room");
    chatSendQueue.setReady("logout-user", "logout-room", true, false);
    chatSendQueue.text("logout-user", "logout-room", "hello");
    await chatSendQueue.reset();
    expect(signal?.aborted).toBe(true);
    finishSend();
    await settle();
    expect(chatSendQueue.snapshot("logout-user", "logout-room")).toEqual([]);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("로그아웃은 이미 시작한 저장을 기다리고 늦은 전송 완료로 다시 저장하지 않는다", async () => {
    let finishSend = () => {};
    let finishSave = () => {};
    mocks.sendText.mockImplementation(() => new Promise<void>((resolve) => { finishSend = resolve; }));
    mocks.save.mockImplementationOnce((value: { key: string }) => new Promise<void>((resolve) => {
      finishSave = () => { mocks.records.set(value.key, value); resolve(); };
    }));
    await chatSendQueue.enter("logout-save-user", "logout-save-room");
    chatSendQueue.setReady("logout-save-user", "logout-save-room", true, false);
    chatSendQueue.text("logout-save-user", "logout-save-room", "hello");
    chatSendQueue.leave("logout-save-user", "logout-save-room");
    await settle();
    let resetDone = false;
    const reset = chatSendQueue.reset().then(() => { resetDone = true; });
    await settle();
    expect(resetDone).toBe(false);
    finishSave();
    await reset;
    mocks.records.clear();
    finishSend();
    await settle();
    expect(mocks.records.size).toBe(0);
    expect(mocks.save).toHaveBeenCalledOnce();
  });

  it("HTTP 성공 후 대조되지 않으면 10초 후 한 번만 보고하고 성공 상태를 유지한다", async () => {
    vi.useFakeTimers();
    mocks.sendText.mockResolvedValue(undefined);
    await chatSendQueue.enter("monitor-user", "monitor-room");
    chatSendQueue.setReady("monitor-user", "monitor-room", true, false);
    chatSendQueue.text("monitor-user", "monitor-room", "private message");
    await settle();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(mocks.reportDelay).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.reportDelay).toHaveBeenCalledWith({ chatType: "TEXT", recoveryReady: true });
    expect(chatSendQueue.snapshot("monitor-user", "monitor-room")[0]?.state).toBe("pending");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(mocks.reportDelay).toHaveBeenCalledOnce();
    chatSendQueue.leave("monitor-user", "monitor-room");
  });

  it("소켓 메시지가 대조되면 지연 보고를 취소한다", async () => {
    vi.useFakeTimers();
    mocks.sendText.mockResolvedValue(undefined);
    await chatSendQueue.enter("matched-user", "matched-room");
    chatSendQueue.setReady("matched-user", "matched-room", true, false);
    chatSendQueue.text("matched-user", "matched-room", "hello");
    await settle();
    const pending = chatSendQueue.snapshot("matched-user", "matched-room")[0];
    if (!pending || pending.chatType !== "TEXT") throw new Error("missing pending message");
    chatSendQueue.echo("matched-user", "matched-room", { ...pending, id: 1 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mocks.reportDelay).not.toHaveBeenCalled();
    expect(chatSendQueue.snapshot("matched-user", "matched-room")).toEqual([]);
    chatSendQueue.leave("matched-user", "matched-room");
  });

  it("백그라운드와 소켓 단절 중에는 보고하지 않고 활성 복귀 후 다시 10초를 기다린다", async () => {
    vi.useFakeTimers();
    let visibility: DocumentVisibilityState = "visible";
    const visibilityMock = vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    mocks.sendText.mockResolvedValue(undefined);
    await chatSendQueue.enter("visibility-user", "visibility-room");
    chatSendQueue.setReady("visibility-user", "visibility-room", true, false);
    chatSendQueue.text("visibility-user", "visibility-room", "hello");
    await settle();
    await vi.advanceTimersByTimeAsync(9_000);
    visibility = "hidden";
    chatSendQueue.refreshMonitoring("visibility-user", "visibility-room");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(mocks.reportDelay).not.toHaveBeenCalled();
    visibility = "visible";
    chatSendQueue.disconnect();
    chatSendQueue.refreshMonitoring("visibility-user", "visibility-room");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(mocks.reportDelay).not.toHaveBeenCalled();
    chatSendQueue.connected();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mocks.reportDelay).toHaveBeenCalledOnce();
    chatSendQueue.leave("visibility-user", "visibility-room");
    visibilityMock.mockRestore();
  });

  it("HTTP 응답 전에 소켓 메시지를 확인하면 늦은 응답이 항목을 되살리지 않는다", async () => {
    vi.useFakeTimers();
    let finish = () => {};
    mocks.sendText.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    await chatSendQueue.enter("early-user", "early-room");
    chatSendQueue.setReady("early-user", "early-room", true, false);
    chatSendQueue.text("early-user", "early-room", "hello");
    const pending = chatSendQueue.snapshot("early-user", "early-room")[0];
    if (!pending || pending.chatType !== "TEXT") throw new Error("missing pending message");
    chatSendQueue.echo("early-user", "early-room", { ...pending, id: 3 });
    finish();
    await settle();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(chatSendQueue.snapshot("early-user", "early-room")).toEqual([]);
    expect(mocks.reportDelay).not.toHaveBeenCalled();
    chatSendQueue.leave("early-user", "early-room");
  });

  it("방을 나간 뒤에는 확인 지연을 보고하지 않는다", async () => {
    vi.useFakeTimers();
    mocks.sendText.mockResolvedValue(undefined);
    await chatSendQueue.enter("leave-monitor-user", "leave-monitor-room");
    chatSendQueue.setReady("leave-monitor-user", "leave-monitor-room", true, false);
    chatSendQueue.text("leave-monitor-user", "leave-monitor-room", "hello");
    await settle();
    chatSendQueue.leave("leave-monitor-user", "leave-monitor-room");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(mocks.reportDelay).not.toHaveBeenCalled();
  });

  it("앱 종료 전 요청 중이던 메시지를 결과 미확인으로 복원하고 서버 메시지와 대조한다", async () => {
    const username = "restore-unknown-user";
    const roomId = "restore-unknown-room";
    const message = { id: "client-1", clientId: "client-1", senderUsername: username, chatRoomUUID: roomId, chatType: "TEXT", content: "hello", imageUrlList: null, createdAt: "2026-01-01 00:00:00", state: "pending" };
    mocks.records.set(`pending:${username}:${roomId}`, { key: `pending:${username}:${roomId}`, items: [{ message, status: "sending", files: [] }] });
    await chatSendQueue.enter(username, roomId);
    const restored = chatSendQueue.snapshot(username, roomId)[0];
    expect(restored?.state).toBe("failed");
    if (!restored || restored.chatType !== "TEXT") throw new Error("missing restored message");
    chatSendQueue.echo(username, roomId, { ...restored, id: 4 });
    expect(chatSendQueue.snapshot(username, roomId)).toEqual([]);
    expect(mocks.sendText).not.toHaveBeenCalled();
    chatSendQueue.leave(username, roomId);
  });

  it("전송 결과 미확인 메시지는 같은 clientId의 서버 메시지로 정리한다", async () => {
    mocks.sendText.mockRejectedValue(new Error("network"));
    await chatSendQueue.enter("unknown-user", "unknown-room");
    chatSendQueue.setReady("unknown-user", "unknown-room", true, false);
    chatSendQueue.text("unknown-user", "unknown-room", "hello");
    await settle();
    const pending = chatSendQueue.snapshot("unknown-user", "unknown-room")[0];
    if (!pending || pending.chatType !== "TEXT") throw new Error("missing pending message");
    expect(pending.state).toBe("failed");
    chatSendQueue.echo("unknown-user", "unknown-room", { ...pending, id: 1, clientId: "other-id" });
    chatSendQueue.echo("unknown-user", "unknown-room", { ...pending, id: 1, senderUsername: "other-user" });
    expect(chatSendQueue.snapshot("unknown-user", "unknown-room")).toHaveLength(1);
    chatSendQueue.echo("unknown-user", "unknown-room", { ...pending, id: 2 });
    expect(chatSendQueue.snapshot("unknown-user", "unknown-room")).toEqual([]);
    expect(mocks.sendText).toHaveBeenCalledOnce();
    chatSendQueue.leave("unknown-user", "unknown-room");
  });

  it("내역 동기화 전에는 전송하지 않고 준비되면 텍스트와 사진을 순서대로 보낸다", async () => {
    vi.useFakeTimers();
    let finishFirst: () => void = () => {};
    mocks.sendText.mockImplementation(() => new Promise<void>((resolve) => { finishFirst = resolve; }));
    mocks.sendImage.mockResolvedValue(undefined);
    const username = "order-user";
    const roomId = "order-room";
    const file = new File(["image"], "photo.png", { type: "image/png" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.text(username, roomId, "hello");
    chatSendQueue.image(username, roomId, { 0: file, length: 1, item: () => file, [Symbol.iterator]: function* () { yield file; } } as unknown as FileList);
    expect(mocks.sendText).not.toHaveBeenCalled();
    expect(mocks.sendImage).not.toHaveBeenCalled();
    chatSendQueue.setReady(username, roomId, true, false);
    expect(mocks.sendText).toHaveBeenCalledOnce();
    expect(mocks.sendImage).not.toHaveBeenCalled();
    finishFirst();
    await settle();
    expect(mocks.sendImage).toHaveBeenCalledOnce();
    chatSendQueue.leave(username, roomId);
    vi.restoreAllMocks();
  });

  it("5초 동안 대기한 메시지는 실패하고 이후 동기화돼도 자동 전송하지 않는다", async () => {
    vi.useFakeTimers();
    const username = "timeout-user";
    const roomId = "timeout-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.text(username, roomId, "hello");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("failed");
    chatSendQueue.setReady(username, roomId, true, false);
    expect(mocks.sendText).not.toHaveBeenCalled();
    chatSendQueue.leave(username, roomId);
  });

  it("방 이탈 후 완료된 API 결과와 사진 원본을 저장한다", async () => {
    let finish: () => void = () => {};
    mocks.sendImage.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    const username = "leave-user";
    const roomId = "leave-room";
    const file = new File(["image"], "photo.png", { type: "image/png" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, true, false);
    chatSendQueue.image(username, roomId, { 0: file, length: 1, item: () => file, [Symbol.iterator]: function* () { yield file; } } as unknown as FileList);
    chatSendQueue.leave(username, roomId);
    await settle();
    finish();
    await settle();
    const saved = mocks.records.get(`pending:${username}:${roomId}`) as { items: { status: string; files: { blob: Blob; name: string }[] }[] };
    expect(saved.items[0]?.status).toBe("sent");
    expect(saved.items[0]?.files[0]?.blob).toBeInstanceOf(Blob);
    expect(saved.items[0]?.files[0]?.name).toBe("photo.png");
    vi.restoreAllMocks();
  });

  it("방 이탈 후 전송을 유지하고 완료 전에 재입장하면 기존 큐를 유지한다", async () => {
    let finish: () => void = () => {};
    let signal: AbortSignal | undefined;
    mocks.sendText.mockImplementation((_room: string, _body: unknown, requestSignal: AbortSignal) => {
      signal = requestSignal;
      return new Promise<void>((resolve) => { finish = resolve; });
    });
    const username = "reenter-user";
    const roomId = "reenter-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, true, false);
    chatSendQueue.text(username, roomId, "hello");
    chatSendQueue.leave(username, roomId);
    await chatSendQueue.enter(username, roomId);
    expect(signal?.aborted).toBe(false);
    finish();
    await settle();
    expect(chatSendQueue.snapshot(username, roomId)).toHaveLength(1);
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("pending");
    chatSendQueue.leave(username, roomId);
  });

  it("전송 결과 저장 전 재입장해도 오래된 요청 중 상태를 실패로 복원하지 않는다", async () => {
    let finishSend = () => {};
    let finishFirstSave = () => {};
    let finishSecondSave = () => {};
    mocks.sendText.mockImplementation(() => new Promise<void>((resolve) => { finishSend = resolve; }));
    mocks.save.mockImplementationOnce((value: { key: string }) => new Promise<void>((resolve) => {
      finishFirstSave = () => { mocks.records.set(value.key, value); resolve(); };
    })).mockImplementationOnce((value: { key: string }) => new Promise<void>((resolve) => {
      finishSecondSave = () => { mocks.records.set(value.key, value); resolve(); };
    }));
    const username = "write-race-user";
    const roomId = "write-race-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, true, false);
    chatSendQueue.text(username, roomId, "hello");
    chatSendQueue.leave(username, roomId);
    await settle();
    finishSend();
    await settle();
    finishFirstSave();
    await settle();

    let entered = false;
    const reentry = chatSendQueue.enter(username, roomId).then(() => { entered = true; });
    await settle();
    expect(entered).toBe(false);
    finishSecondSave();
    await reentry;
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("pending");
    expect(mocks.sendText).toHaveBeenCalledOnce();
    chatSendQueue.leave(username, roomId);
  });

  it("다른 방의 대기 중인 저장은 현재 방의 저장과 복원을 막지 않는다", async () => {
    let finishOtherSave = () => {};
    mocks.save.mockImplementation((value: { key: string; items: unknown[] }) => {
      if (value.key.endsWith(":isolated-room-a")) {
        return new Promise<void>((resolve) => { finishOtherSave = () => { mocks.records.set(value.key, value); resolve(); }; });
      }
      if (value.items.length) mocks.records.set(value.key, value);
      return Promise.resolve();
    });
    await chatSendQueue.enter("isolated-user", "isolated-room-a");
    chatSendQueue.text("isolated-user", "isolated-room-a", "a");
    chatSendQueue.setReady("isolated-user", "isolated-room-a", false, true);
    chatSendQueue.leave("isolated-user", "isolated-room-a");
    await settle();
    await chatSendQueue.enter("isolated-user", "isolated-room-b");
    chatSendQueue.text("isolated-user", "isolated-room-b", "b");
    chatSendQueue.setReady("isolated-user", "isolated-room-b", false, true);
    chatSendQueue.leave("isolated-user", "isolated-room-b");
    await settle();
    await chatSendQueue.enter("isolated-user", "isolated-room-b");
    expect(chatSendQueue.snapshot("isolated-user", "isolated-room-b")[0]?.content).toBe("b");
    chatSendQueue.leave("isolated-user", "isolated-room-b");
    finishOtherSave();
    await settle();
  });

  it("응답을 받기 전 앱이 종료되면 사진을 실패 상태로 복원하고 사용자가 재전송할 수 있다", async () => {
    mocks.sendImage.mockImplementationOnce(() => new Promise<void>(() => {})).mockResolvedValue(undefined);
    const username = "restore-user";
    const roomId = "restore-room";
    const file = new File(["image"], "photo.png", { type: "image/png" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, true, false);
    chatSendQueue.image(username, roomId, { 0: file, length: 1, item: () => file, [Symbol.iterator]: function* () { yield file; } } as unknown as FileList);
    chatSendQueue.leave(username, roomId);
    await settle();

    vi.resetModules();
    const fresh = (await import("./chat-send-queue")).chatSendQueue;
    await fresh.enter(username, roomId);
    const restored = fresh.snapshot(username, roomId)[0];
    expect(restored?.state).toBe("failed");
    expect(restored?.imageUrlList).toEqual(["blob:photo"]);
    expect(mocks.sendImage).toHaveBeenCalledTimes(1);
    fresh.setReady(username, roomId, true, false);
    if (restored) fresh.retry(username, roomId, restored);
    await settle();
    expect(mocks.sendImage).toHaveBeenCalledTimes(2);
    fresh.leave(username, roomId);
    vi.restoreAllMocks();
  });

  it("요청 중 삭제한 항목은 늦은 응답과 방 이탈 후에도 복구되지 않는다", async () => {
    let finish: () => void = () => {};
    mocks.sendText.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    const username = "delete-user";
    const roomId = "delete-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, true, false);
    chatSendQueue.text(username, roomId, "hello");
    const message = chatSendQueue.snapshot(username, roomId)[0];
    if (message) chatSendQueue.remove(username, roomId, message.id);
    chatSendQueue.leave(username, roomId);
    finish();
    await settle();
    const saved = mocks.records.get(`pending:${username}:${roomId}`) as { items: unknown[] };
    expect(saved.items).toEqual([]);
    expect(chatSendQueue.snapshot(username, roomId)).toEqual([]);
  });

  it.each(["text", "image"] as const)("%s 전송 중 소켓이 끊기면 방 이탈 후에도 요청을 중단하고 실패로 남긴다", async (kind) => {
    let finish: () => void = () => {};
    let signal: AbortSignal | undefined;
    const send = kind === "text" ? mocks.sendText : mocks.sendImage;
    send.mockImplementation((_roomId: string, _body: unknown, requestSignal: AbortSignal) => {
      signal = requestSignal;
      return new Promise<void>((resolve) => { finish = resolve; });
    });
    const username = `disconnect-${kind}`;
    const roomId = `disconnect-${kind}`;
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.setReady(username, roomId, true, false);
    if (kind === "text") {
      chatSendQueue.text(username, roomId, "hello");
    } else {
      const file = new File(["image"], "photo.png", { type: "image/png" });
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
      chatSendQueue.image(username, roomId, { 0: file, length: 1, item: () => file, [Symbol.iterator]: function* () { yield file; } } as unknown as FileList);
    }
    chatSendQueue.leave(username, roomId);
    chatSendQueue.disconnect();
    expect(signal?.aborted).toBe(true);
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("failed");
    finish();
    await settle();
    const saved = mocks.records.get(`pending:${username}:${roomId}`) as { items: { status: string }[] };
    expect(saved.items[0]?.status).toBe("unknown");
    await chatSendQueue.enter(username, roomId);
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("failed");
    chatSendQueue.leave(username, roomId);
    vi.restoreAllMocks();
  });

  it("같은 방의 텍스트와 사진은 첫 전송부터 5초를 공유하고 만료 후 새 전송은 복구 전에 실패한다", async () => {
    vi.useFakeTimers();
    const username = "bundle-user";
    const roomId = "bundle-room";
    const file = new File(["image"], "photo.png", { type: "image/png" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.text(username, roomId, "hello");
    await vi.advanceTimersByTimeAsync(2_000);
    chatSendQueue.image(username, roomId, { 0: file, length: 1, item: () => file, [Symbol.iterator]: function* () { yield file; } } as unknown as FileList);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(chatSendQueue.snapshot(username, roomId).map((message) => message.state)).toEqual(["failed", "failed"]);
    chatSendQueue.text(username, roomId, "later");
    expect(chatSendQueue.snapshot(username, roomId).at(-1)?.state).toBe("failed");
    expect(mocks.sendText).not.toHaveBeenCalled();
    expect(mocks.sendImage).not.toHaveBeenCalled();
    chatSendQueue.setReady(username, roomId, true, false);
    chatSendQueue.text(username, roomId, "after-recovery");
    expect(mocks.sendText).toHaveBeenCalledOnce();
    expect(mocks.sendText).toHaveBeenCalledWith(roomId, expect.objectContaining({ content: "after-recovery" }), expect.any(AbortSignal));
    chatSendQueue.leave(username, roomId);
    vi.restoreAllMocks();
  });

  it("복구 최종 실패는 대기 항목을 바로 실패시키고 복구 성공 뒤에만 새 전송을 허용한다", async () => {
    const username = "final-user";
    const roomId = "final-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.text(username, roomId, "hello");
    chatSendQueue.text(username, roomId, "again");
    chatSendQueue.setReady(username, roomId, false, true);
    expect(chatSendQueue.snapshot(username, roomId).map((message) => message.state)).toEqual(["failed", "failed"]);
    chatSendQueue.text(username, roomId, "blocked");
    expect(chatSendQueue.snapshot(username, roomId).at(-1)?.state).toBe("failed");
    expect(mocks.sendText).not.toHaveBeenCalled();
    chatSendQueue.setReady(username, roomId, true, false);
    const failed = chatSendQueue.snapshot(username, roomId)[0];
    if (failed) chatSendQueue.retry(username, roomId, failed);
    await settle();
    expect(mocks.sendText).toHaveBeenCalledOnce();
    chatSendQueue.leave(username, roomId);
  });

  it("대기 중 삭제는 종료 시각을 늘리지 않고 삭제 항목을 실패로 바꾸지 않는다", async () => {
    vi.useFakeTimers();
    const username = "delete-wait-user";
    const roomId = "delete-wait-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.text(username, roomId, "first");
    chatSendQueue.text(username, roomId, "second");
    const first = chatSendQueue.snapshot(username, roomId)[0];
    if (first) chatSendQueue.remove(username, roomId, first.id);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(chatSendQueue.snapshot(username, roomId).map((message) => message.content)).toEqual(["second"]);
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("failed");
    expect(mocks.sendText).not.toHaveBeenCalled();
    chatSendQueue.leave(username, roomId);
  });

  it("공통 대기보다 먼저 복구되면 남은 pending만 순서대로 보내고 늦은 만료는 적용하지 않는다", async () => {
    vi.useFakeTimers();
    let finishFirst: () => void = () => {};
    mocks.sendText.mockImplementationOnce(() => new Promise<void>((resolve) => { finishFirst = resolve; }));
    mocks.sendImage.mockResolvedValue(undefined);
    const username = "early-user";
    const roomId = "early-room";
    const file = new File(["image"], "photo.png", { type: "image/png" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.text(username, roomId, "hello");
    chatSendQueue.image(username, roomId, { 0: file, length: 1, item: () => file, [Symbol.iterator]: function* () { yield file; } } as unknown as FileList);
    await vi.advanceTimersByTimeAsync(2_000);
    chatSendQueue.setReady(username, roomId, true, false);
    expect(mocks.sendText).toHaveBeenCalledOnce();
    finishFirst();
    await settle();
    expect(mocks.sendImage).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(chatSendQueue.snapshot(username, roomId).every((message) => message.state !== "failed")).toBe(true);
    chatSendQueue.leave(username, roomId);
    vi.restoreAllMocks();
  });

  it("단절은 이미 흐르던 공통 대기를 다시 시작하지 않는다", async () => {
    vi.useFakeTimers();
    const username = "disconnect-wait-user";
    const roomId = "disconnect-wait-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.text(username, roomId, "hello");
    await vi.advanceTimersByTimeAsync(4_000);
    chatSendQueue.disconnect();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("failed");
    expect(mocks.sendText).not.toHaveBeenCalled();
    chatSendQueue.connected();
    chatSendQueue.leave(username, roomId);
  });

  it("단절과 만료 뒤에는 연결만으로 재전송하지 않고 준비가 열린 다음 수동 재전송만 한 번 요청한다", async () => {
    vi.useFakeTimers();
    const username = "blocked-retry-user";
    const roomId = "blocked-retry-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.text(username, roomId, "hello");
    chatSendQueue.disconnect();
    await vi.advanceTimersByTimeAsync(5_000);
    const failed = chatSendQueue.snapshot(username, roomId)[0];
    expect(failed?.state).toBe("failed");
    expect(mocks.sendText).not.toHaveBeenCalled();
    if (failed) chatSendQueue.retry(username, roomId, failed);
    expect(mocks.sendText).not.toHaveBeenCalled();
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("failed");
    chatSendQueue.connected();
    const stillFailed = chatSendQueue.snapshot(username, roomId)[0];
    if (stillFailed) chatSendQueue.retry(username, roomId, stillFailed);
    expect(mocks.sendText).not.toHaveBeenCalled();
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("failed");
    chatSendQueue.setReady(username, roomId, true, false);
    await settle();
    expect(mocks.sendText).not.toHaveBeenCalled();
    const recoverable = chatSendQueue.snapshot(username, roomId)[0];
    if (recoverable) chatSendQueue.retry(username, roomId, recoverable);
    await settle();
    expect(mocks.sendText).toHaveBeenCalledOnce();
    expect(mocks.sendText).toHaveBeenCalledWith(roomId, expect.objectContaining({ content: "hello" }), expect.any(AbortSignal));
    chatSendQueue.leave(username, roomId);
  });

  it("끊긴 동안 넣은 준비는 연결만 복구되면 재전송 요청을 만들지 않는다", async () => {
    vi.useFakeTimers();
    const username = "ready-while-down-user";
    const roomId = "ready-while-down-room";
    await chatSendQueue.enter(username, roomId);
    chatSendQueue.text(username, roomId, "hello");
    chatSendQueue.disconnect();
    chatSendQueue.setReady(username, roomId, true, false);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("failed");
    expect(mocks.sendText).not.toHaveBeenCalled();
    chatSendQueue.connected();
    const failed = chatSendQueue.snapshot(username, roomId)[0];
    if (failed) chatSendQueue.retry(username, roomId, failed);
    await settle();
    expect(mocks.sendText).not.toHaveBeenCalled();
    expect(chatSendQueue.snapshot(username, roomId)[0]?.state).toBe("failed");
    chatSendQueue.leave(username, roomId);
  });

});
