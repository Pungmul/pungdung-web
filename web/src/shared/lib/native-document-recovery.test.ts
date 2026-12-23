import { expect, it, vi } from "vitest";

import { createDocumentRecovery, observeConnectivity } from "../../../../native/src/core/webview/lib/document-recovery";

it("복구할 때 내부 주소의 검색 조건과 해시를 유지하고 외부 주소는 버린다", () => {
  const history = createDocumentRecovery("/home");
  history.observe("/board/2?q=abc#post");
  history.observe("https://outside.example/a");
  expect(history.current()).toBe("/board/2?q=abc#post");
});

it("인증 콜백과 API는 다시 요청하지 않고 로그인 화면에서 복구한다", () => {
  const history = createDocumentRecovery("/kakao/callback?token=test");
  expect(history.current()).toBe("/login");
  history.observe("/home");
  history.observe("/api/auth/kakao/callback?code=test");
  expect(history.current()).toBe("/login");
  history.observe("/home?from=api");
  expect(history.current()).toBe("/home?from=api");
});

it("렌더러가 연속 종료되면 자동 복원을 멈추고 재시도를 기다린다", () => {
  const history = createDocumentRecovery("/login");
  expect(history.canRestore(0)).toBe(true);
  expect(history.canRestore(5000)).toBe(false);
  expect(history.canRestore(35000)).toBe(true);
});

it("오프라인 알림 뒤에 이전 온라인 조회가 도착해도 실제 연결이 복구될 때까지 기다린다", async () => {
  const changed = vi.fn();
  const remove = vi.fn();
  let emit!: (state: { isConnected: boolean; isInternetReachable?: boolean }) => void;
  const stop = observeConnectivity({
    addNetworkStateListener(listener) {
      emit = listener;
      return { remove };
    },
    getNetworkStateAsync: async () => ({ isConnected: true }),
  }, changed);

  emit({ isConnected: true, isInternetReachable: false });
  await Promise.resolve();
  expect(changed.mock.calls).toEqual([[false]]);
  emit({ isConnected: true });
  expect(changed.mock.calls).toEqual([[false], [true]]);

  stop();
  emit({ isConnected: false });
  expect(changed).toHaveBeenCalledTimes(2);
  expect(remove).toHaveBeenCalledOnce();
});

it("화면을 떠난 뒤에는 늦게 끝난 초기 네트워크 조회를 무시한다", async () => {
  const changed = vi.fn();
  const stop = observeConnectivity({
    addNetworkStateListener: () => ({ remove: vi.fn() }),
    getNetworkStateAsync: async () => ({ isConnected: false }),
  }, changed);
  stop();
  await Promise.resolve();
  expect(changed).not.toHaveBeenCalled();
});
