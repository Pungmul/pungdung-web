import { expect, it } from "vitest";

import { createDocumentRecovery } from "../../../../native/src/navigation/document-recovery";

it("복구할 때 내부 주소의 검색 조건과 해시를 유지하고 외부 주소는 버린다", () => {
  const history = createDocumentRecovery("/home");
  history.observe("/board/2?q=abc#post");
  history.observe("https://outside.example/a");
  expect(history.current()).toBe("/board/2?q=abc#post");
});

it("렌더러가 연속 종료되면 자동 복원을 멈추고 재시도를 기다린다", () => {
  const history = createDocumentRecovery("/login");
  expect(history.canRestore(0)).toBe(true);
  expect(history.canRestore(5000)).toBe(false);
  expect(history.canRestore(35000)).toBe(true);
});
