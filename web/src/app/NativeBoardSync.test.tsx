import type { PropsWithChildren } from "react";

import { InfiniteQueryObserver, QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { APP_ACTIVE_EVENT, BOARD_CHANGES_VERSION, type BoardChange } from "@pungdung/bridge-contract";
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as queryConfig from "@/core/config/queryClient";
import { OfflineNotice } from "@/shared/components/OfflineNotice";
import { BOARD_SYNC_FALLBACK_KEY } from "@/shared/lib/boardSyncFallback";
import { recordNativeBoardChange } from "@/shared/lib/native-app-info";
import { boardQueries } from "@/features/board/queries";
import * as commentApi from "@/features/comment/api/client";
import { useCreateCommentAction } from "@/features/comment/hooks/actions/useCreateCommentAction";
import { commentQueries } from "@/features/comment/queries";
import * as postApi from "@/features/post/api/client";
import { useUpdatePostEditorAction } from "@/features/post/hooks/actions/useUpdatePostEditorAction";
import { postQueries } from "@/features/post/queries";

import { NativeBoardSync } from "./NativeBoardSync";
import { createSessionStore } from "../../../native/src/core/session";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const back = vi.hoisted(() => vi.fn());
vi.mock("@/shared/lib/useScreenRouter", () => ({ useScreenRouter: () => ({ back }) }));
const bridge = vi.hoisted(() => ({
  isWebViewBridgeAvailable: true,
  isNativeMethodAvailable: () => true,
  getAppInfo: vi.fn(),
  recordBoardChange: vi.fn(),
  readBoardChanges: vi.fn(),
}));
vi.mock("@webview-bridge/web", () => ({ linkBridge: () => bridge }));

const detail = postQueries.detailKey(42);
const list = boardQueries.postList(3).queryKey;
let session: ReturnType<typeof createSessionStore>;
const stop: Array<() => void> = [];

function screen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  stop.push(() => client.clear());
  return client;
}

function observe(client: QueryClient, key: readonly unknown[], load: () => Promise<string>) {
  client.setQueryData(key, "이전");
  const observer = new QueryObserver(client, { queryKey: key, queryFn: load });
  stop.unshift(observer.subscribe(() => {}));
}

function activate(cursor: number) {
  window.__pungdungActivation = session.activate();
  window.__pungdungBoardCursor = cursor;
  window.__pungdungBoardRevision = session.boardChanges.getRevision();
  window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true }));
}

function show(client: QueryClient, cursor = 0) {
  vi.spyOn(queryConfig, "getQueryClient").mockReturnValue(client);
  activate(cursor);
  return render(<NativeBoardSync />);
}

beforeEach(() => {
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp", onLine: true });
  vi.stubGlobal("ReactNativeWebView", { postMessage: vi.fn() });
  session = createSessionStore();
  bridge.getAppInfo.mockResolvedValue({
    bridgeVersion: BOARD_CHANGES_VERSION, capabilities: { boardChanges: true },
  });
  bridge.recordBoardChange.mockImplementation(session.boardChanges.recordBoardChange);
  bridge.readBoardChanges.mockImplementation(session.boardChanges.readBoardChanges);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  stop.splice(0).forEach((release) => release());
  delete window.__pungdungActivation;
  delete window.__pungdungBoardRevision;
  delete window.__pungdungBoardCursor;
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe("네이티브 스택에서 게시글 변경 반영", () => {
  it("댓글 저장 뒤 목록 조회가 실패하면 복귀 시 저장을 반복하지 않고 조회만 복구한다", async () => {
    const client = screen();
    const key = commentQueries.listKey(42);
    const load = vi.fn().mockRejectedValueOnce(new Error("server")).mockResolvedValueOnce("새 값");
    const create = vi.spyOn(commentApi, "createComment").mockResolvedValue({});
    observe(client, key, load);
    show(client);
    const wrapper = ({ children }: PropsWithChildren) =>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(useCreateCommentAction, { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ postId: 42, comment: "댓글", anonymity: false });
    });
    await waitFor(() => expect(client.getQueryState(key)?.status).toBe("error"));
    expect(window.__pungdungBoardCursor).toBe(0);
    act(() => activate(0));
    await waitFor(() => expect(client.getQueryData(key)).toBe("새 값"));
    expect(window.__pungdungBoardCursor).toBe(1);
    expect(create).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("수정 완료를 기록하고 돌아갈 때 서로 다른 상세와 목록 화면이 각각 한 번씩 다시 읽는다", async () => {
    const board = screen();
    const article = screen();
    const editor = screen();
    const getList = vi.fn(async () => "새 목록");
    const getPost = vi.fn(async () => "수정됨");
    observe(board, list, getList);
    observe(article, detail, getPost);
    vi.spyOn(postApi, "updatePost").mockResolvedValue({ postId: 42 });
    const order: number[] = [];
    back.mockImplementation(() => order.push(session.boardChanges.getRevision()));
    activate(0);
    const wrapper = ({ children }: PropsWithChildren) =>
      <QueryClientProvider client={editor}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useUpdatePostEditorAction({ reset: vi.fn() }), { wrapper });
    await act(() => result.current.submitPostUpdate({ postId: 42, formData: new FormData(), hasImageUpload: false }));
    expect(order).toEqual([1]);
    expect(getList).not.toHaveBeenCalled();
    expect(getPost).not.toHaveBeenCalled();

    const view = show(article);
    await waitFor(() => expect(article.getQueryData(detail)).toBe("수정됨"));
    expect(getList).not.toHaveBeenCalled();
    view.unmount();
    show(board);
    await waitFor(() => expect(board.getQueryData(list)).toBe("새 목록"));
    activate(1);
    expect(getPost).toHaveBeenCalledTimes(1);
    expect(getList).toHaveBeenCalledTimes(1);
    expect(bridge.readBoardChanges).toHaveBeenCalledTimes(2);
  });

  it("세 페이지를 읽은 게시판은 첫 페이지로 초기화하지 않고 세 번째 페이지까지 갱신한다", async () => {
    const board = screen();
    const key: readonly unknown[] = list;
    const pageParams = [1, 2, 3];
    board.setQueryData(key, { pages: ["1", "2", "수정 전"], pageParams });
    const pagesRead: number[] = [];
    const observer = new InfiniteQueryObserver(board, {
      queryKey: key,
      initialPageParam: 1,
      getNextPageParam: (_, pages) => pages.length + 1,
      queryFn: async ({ pageParam }) => {
        pagesRead.push(pageParam);
        return pageParam === 3 ? "수정 후" : String(pageParam);
      },
    });
    stop.unshift(observer.subscribe(() => {}));
    await session.boardChanges.recordBoardChange(session.activate(), { kind: "updated", postId: 42 });
    show(board);
    await waitFor(() => expect(window.__pungdungBoardCursor).toBe(1));
    expect(pagesRead).toEqual(pageParams);
    expect(board.getQueryData(key)).toEqual({ pages: ["1", "2", "수정 후"], pageParams });
  });

  it("저장 후 변경 기록이 RN에 도달하지 않아도 이전 문서가 복귀할 때 한 번만 다시 읽는다", async () => {
    const article = screen();
    const load = vi.fn(async () => "변경 후");
    observe(article, detail, load);
    show(article);
    activate(0);
    bridge.recordBoardChange.mockRejectedValueOnce(new Error("전송 실패"));
    expect(await recordNativeBoardChange({ kind: "updated", postId: 42 })).toBe(false);
    expect(session.boardChanges.getRevision()).toBe(0);
    expect(load).not.toHaveBeenCalled();
    activate(0);
    await waitFor(() => expect(article.getQueryData(detail)).toBe("변경 후"));
    activate(0);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("화면을 벗어난 뒤 도착한 저장 성공은 네트워크 복구 때 누락 없이 반영한다", async () => {
    const board = screen();
    const load = vi.fn(async () => "새 목록");
    observe(board, list, load);
    show(board);
    window.__pungdungActivation = 0;
    await recordNativeBoardChange({ kind: "comment", postId: 42 });
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp", onLine: false });
    activate(0);
    expect(load).not.toHaveBeenCalled();
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp", onLine: true });
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(board.getQueryData(list)).toBe("새 목록"));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("연결이 복원되면 공통 오프라인 안내와 변경 이력 처리가 같은 목록을 한 번만 조회한다", async () => {
    const client = screen();
    const options = boardQueries.postList(3);
    const page = {
      list: [], total: 0, pageNum: 1, pageSize: 10, hotPost: null,
      isFirstPage: true, isLastPage: true, hasPreviousPage: false, hasNextPage: false,
    };
    const load = vi.fn(async () => page);
    const observer = new InfiniteQueryObserver(client, {
      ...options, queryFn: load, initialData: { pages: [page], pageParams: [1] },
    });
    stop.unshift(observer.subscribe(() => {}));
    const other = vi.fn(async () => "갱신");
    observe(client, ["other"], other);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp", onLine: false });
    await session.boardChanges.recordBoardChange(session.activate(), { kind: "liked", postId: 42 });
    vi.spyOn(queryConfig, "getQueryClient").mockReturnValue(client);
    activate(0);
    let release!: () => void;
    const delay = new Promise<void>((resolve) => { release = resolve; });
    bridge.readBoardChanges.mockImplementationOnce(async () => {
      await delay;
      return [{ kind: "liked", postId: 42 }];
    });
    render(<QueryClientProvider client={client}><OfflineNotice /><NativeBoardSync /></QueryClientProvider>);
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp", onLine: true });
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await waitFor(() => expect(other).toHaveBeenCalledTimes(1));
    release();
    await waitFor(() => expect(window.__pungdungBoardCursor).toBe(1));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("다른 문서의 전송 누락이 재조회 도중 발생하면 마지막 변경까지 다시 확인한다", async () => {
    const client = screen();
    let finish!: (value: string) => void;
    const pending = new Promise<string>((resolve) => { finish = resolve; });
    const load = vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce("마지막 변경");
    observe(client, detail, load);
    show(client);

    const signal = (value: string) => {
      localStorage.setItem(BOARD_SYNC_FALLBACK_KEY, value);
      window.dispatchEvent(new StorageEvent("storage", { key: BOARD_SYNC_FALLBACK_KEY }));
    };
    signal("첫째");
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    signal("둘째");
    finish("첫 변경");
    await waitFor(() => expect(client.getQueryData(detail)).toBe("마지막 변경"));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("저장소가 차단되면 복귀할 때 게시글만 다시 확인한다", async () => {
    const client = screen();
    const load = vi.fn(async () => "최신");
    observe(client, detail, load);
    client.setQueryData(["chat"], "유지");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("읽기 제한"); });
    show(client);
    expect(load).not.toHaveBeenCalled();
    activate(0);
    await waitFor(() => expect(client.getQueryData(detail)).toBe("최신"));
    expect(client.getQueryState(["chat"])?.isInvalidated).toBe(false);
  });

  it("변경 기록 응답을 잃어도 저장을 반복하지 않고 복귀한 화면은 기록을 읽는다", async () => {
    const editor = screen();
    const article = screen();
    const patch = vi.spyOn(postApi, "updatePost").mockResolvedValue({ postId: 42 });
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    let reject!: (error: Error) => void;
    bridge.recordBoardChange.mockImplementationOnce(async (id: number, change: BoardChange) => {
      await session.boardChanges.recordBoardChange(id, change);
      return new Promise<number>((_, fail) => { reject = fail; });
    });
    activate(0);
    const wrapper = ({ children }: PropsWithChildren) =>
      <QueryClientProvider client={editor}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useUpdatePostEditorAction({ reset: vi.fn() }), { wrapper });
    let saving!: Promise<void>;
    act(() => {
      saving = result.current.submitPostUpdate({ postId: 42, formData: new FormData(), hasImageUpload: false });
    });
    await waitFor(() => {
      expect(session.boardChanges.getRevision()).toBe(1);
      expect(result.current.isSubmittingPostUpdate).toBe(true);
    });
    expect(back).not.toHaveBeenCalled();
    await act(async () => {
      reject(new Error("응답 유실"));
      await saving;
    });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
    expect(back).toHaveBeenCalledTimes(1);
    article.setQueryData(detail, "기존");
    show(article);
    await waitFor(() => expect(article.getQueryState(detail)?.isInvalidated).toBe(true));
  });

  it("댓글과 추천이 중복되어도 해당 글과 목록만 무효화하고 다른 글, 게시판 정보와 채팅을 유지한다", async () => {
    const client = screen();
    const affected = [
      detail, list, boardQueries.searchPostList(3, "검색").queryKey,
      boardQueries.hotPostList().queryKey, boardQueries.myPostList().queryKey,
      boardQueries.myCommentList().queryKey, commentQueries.listKey(42),
    ];
    const unrelated = [postQueries.detailKey(7), commentQueries.listKey(7),
      boardQueries.list().queryKey, boardQueries.boardInfo(3).queryKey, ["chat", "list"]];
    for (const key of [...affected, ...unrelated]) client.setQueryData(key, "유지");
    const id = session.activate();
    await session.boardChanges.recordBoardChange(id, { kind: "liked", postId: 42 });
    await session.boardChanges.recordBoardChange(id, { kind: "comment", postId: 42 });
    show(client);
    await waitFor(() => expect(window.__pungdungBoardCursor).toBe(2));
    for (const key of affected) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    for (const key of unrelated) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  });

  it("재조회 실패 시 변경 번호를 소비하지 않고 다음 활성화에서 다시 조회한다", async () => {
    const client = screen();
    const getPost = vi.fn().mockRejectedValueOnce(new Error("오프라인")).mockResolvedValueOnce("복구");
    observe(client, detail, getPost);
    await session.boardChanges.recordBoardChange(session.activate(), { kind: "updated", postId: 42 });
    show(client);
    await waitFor(() => expect(client.getQueryState(detail)?.status).toBe("error"));
    expect(window.__pungdungBoardCursor).toBe(0);
    activate(0);
    await waitFor(() => expect(client.getQueryData(detail)).toBe("복구"));
    expect(window.__pungdungBoardCursor).toBe(1);
  });

  it("늦게 도착한 이전 화면의 읽기 응답은 적용하지 않는다", async () => {
    const client = screen();
    client.setQueryData(detail, "기존");
    let release!: (value: BoardChange[]) => void;
    const delayed = new Promise<BoardChange[]>((resolve) => { release = resolve; });
    bridge.readBoardChanges.mockReturnValueOnce(delayed);
    await session.boardChanges.recordBoardChange(session.activate(), { kind: "updated", postId: 42 });
    show(client);
    await waitFor(() => expect(bridge.readBoardChanges).toHaveBeenCalled());
    window.__pungdungActivation = 0;
    await act(async () => release([{ kind: "updated", postId: 42 }]));
    expect(client.getQueryState(detail)?.isInvalidated).toBe(false);
    expect(window.__pungdungBoardCursor).toBe(0);
  });

  it("수정 전에 시작한 최초 조회가 늦게 끝나도 변경 후 조회한 본문을 유지한다", async () => {
    const client = screen();
    let release!: (value: string) => void;
    const delayed = new Promise<string>((resolve) => { release = resolve; });
    const load = vi.fn().mockReturnValueOnce(delayed).mockResolvedValueOnce("변경 후");
    const observer = new QueryObserver(client, { queryKey: detail, queryFn: load });
    stop.unshift(observer.subscribe(() => {}));
    expect(load).toHaveBeenCalledTimes(1);
    await session.boardChanges.recordBoardChange(session.activate(), { kind: "updated", postId: 42 });
    show(client);
    await waitFor(() => expect(client.getQueryData(detail)).toBe("변경 후"));
    await act(async () => release("변경 전"));
    expect(client.getQueryData(detail)).toBe("변경 후");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("작성 중인 화면이 다시 활성화돼도 상세 재조회로 입력값을 초기화하지 않는다", async () => {
    const client = screen();
    const load = vi.fn(async () => "서버 값");
    observe(client, detail, load);
    await session.boardChanges.recordBoardChange(session.activate(), { kind: "updated", postId: 42 });
    window.history.replaceState(null, "", "/board/p?documentId=42");
    try {
      show(client);
      activate(0);
      expect(bridge.readBoardChanges).not.toHaveBeenCalled();
      expect(load).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("기존 앱은 복귀할 때 게시글 캐시만 재검증한다", async () => {
    const client = screen();
    client.setQueryData(detail, "기존");
    const infoKey: readonly unknown[] = boardQueries.boardInfo(3).queryKey;
    client.setQueryData(infoKey, "게시판명");
    vi.spyOn(queryConfig, "getQueryClient").mockReturnValue(client);
    window.__pungdungActivation = session.activate();
    render(<NativeBoardSync />);
    expect(client.getQueryState(detail)?.isInvalidated).toBe(false);
    window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true }));
    await waitFor(() => expect(client.getQueryState(detail)?.isInvalidated).toBe(true));
    expect(client.getQueryState(infoKey)?.isInvalidated).toBe(false);
    expect(bridge.readBoardChanges).not.toHaveBeenCalled();
  });

  it("댓글 추천은 댓글 목록만 다시 읽는다", async () => {
    const client = screen();
    const comments = commentQueries.listKey(42);
    for (const key of [detail, list, comments]) client.setQueryData(key, "기존");
    await session.boardChanges.recordBoardChange(session.activate(), { kind: "commentLiked", postId: 42 });
    show(client);
    await waitFor(() => expect(window.__pungdungBoardCursor).toBe(1));
    expect(client.getQueryState(comments)?.isInvalidated).toBe(true);
    expect(client.getQueryState(detail)?.isInvalidated).toBe(false);
    expect(client.getQueryState(list)?.isInvalidated).toBe(false);
  });

  it.each([false, true])("일반 웹과 PWA에서는 네이티브 변경을 읽거나 기록하지 않는다 (설치 상태 %s)", async (standalone) => {
    vi.stubGlobal("matchMedia", () => ({ matches: standalone }));
    vi.stubGlobal("navigator", { userAgent: "Mobile Safari", onLine: true, standalone });
    const client = screen();
    await session.boardChanges.recordBoardChange(session.activate(), { kind: "updated", postId: 42 });
    show(client);
    expect(await recordNativeBoardChange({ kind: "created", postId: 10 })).toBe(false);
    expect(bridge.readBoardChanges).not.toHaveBeenCalled();
    expect(bridge.recordBoardChange).not.toHaveBeenCalled();
    expect(localStorage.getItem(BOARD_SYNC_FALLBACK_KEY)).toBeNull();
  });
});

it("상세 WebView가 수정 화면에서 복귀하면 서버 본문을 다시 받는다", async () => {
  const path = window.location.pathname;
  try {
    window.history.replaceState({}, "", "/board/d/42");
    await session.boardChanges.recordBoardChange(session.activate(), { kind: "updated", postId: 42 });
    show(screen());
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  } finally {
    window.history.replaceState({}, "", path);
  }
});
