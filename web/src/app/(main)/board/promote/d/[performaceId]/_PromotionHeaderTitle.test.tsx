import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PromotionHeaderTitle } from "./_PromotionHeaderTitle";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("본문 제목이 헤더에 완전히 가려질 때만 헤더 제목을 표시한다", () => {
  const profileTitle = document.createElement("div");
  let bottom = 900;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return new DOMRect(0, 0, 320, this === profileTitle ? bottom : 50);
    }
  );

  render(
    <PromotionHeaderTitle title="연합공연" profileTitleRef={{ current: profileTitle }} />
  );
  const title = screen.getByText("연합공연");
  expect(title).not.toBeVisible();
  expect(title).toHaveAttribute("aria-hidden", "true");

  bottom = 51;
  fireEvent.scroll(document.body);
  expect(title).not.toBeVisible();

  bottom = 50;
  fireEvent.scroll(document.body);
  expect(title).toBeVisible();
  expect(title).toHaveAttribute("aria-hidden", "false");

  bottom = 70;
  fireEvent.scroll(document.body);
  expect(title).toBeInTheDocument();
  expect(title).not.toBeVisible();
  expect(title).toHaveAttribute("aria-hidden", "true");
});
