import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PromotionShareButton } from "./PromotionShareButton";

vi.mock("@/shared/store", () => ({ Toast: { show: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each(["일반 브라우저", "외부 RN 브라우저"])("%s에서는 홍보 링크를 클립보드에 복사한다", async (host) => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const postMessage = vi.fn();
  vi.stubGlobal("navigator", { userAgent: "Android wv", clipboard: { writeText } });
  if (host === "외부 RN 브라우저") vi.stubGlobal("ReactNativeWebView", { postMessage });

  render(<PromotionShareButton />);
  fireEvent.click(screen.getByRole("button", { name: "공유" }));

  await waitFor(() => expect(writeText).toHaveBeenCalledExactlyOnceWith(location.origin + location.pathname));
  expect(postMessage).not.toHaveBeenCalled();
});
