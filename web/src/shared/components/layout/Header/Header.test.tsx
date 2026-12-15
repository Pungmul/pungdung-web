import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { Header } from "./Header";

vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn() }) }));
vi.mock("@/shared/lib/view/view-store-provider", () => ({ useView: () => "webview" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("웹뷰 헤더에서 손을 떼기만 하면 이동하지 않고 클릭할 때 한 번만 뒤로 간다", () => {
  const postMessage = vi.fn();
  vi.stubGlobal("ReactNativeWebView", { postMessage });
  const back = vi.fn();
  render(<Header title="게시판" onLeftClick={back} />);
  const button = screen.getByRole("button", { name: "뒤로 가기" });
  const touch = { pointerType: "touch", isPrimary: true, pointerId: 1 };

  fireEvent.pointerDown(button, touch);
  fireEvent.pointerUp(button, touch);
  fireEvent.touchEnd(button);
  expect(back).not.toHaveBeenCalled();
  expect(postMessage).not.toHaveBeenCalled();

  fireEvent.click(button, { detail: 1 });
  expect(back).toHaveBeenCalledOnce();
});
