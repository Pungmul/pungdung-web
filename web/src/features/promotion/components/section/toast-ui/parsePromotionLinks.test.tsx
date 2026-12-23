import { cleanup, render, screen } from "@testing-library/react";
import { Viewer } from "@toast-ui/react-editor";
import { afterEach, expect, it } from "vitest";

import { parsePromotionLinks } from "./parsePromotionLinks";

afterEach(cleanup);

it("짧은 도메인과 조사 앞의 예매 주소를 연결하고 원문을 유지한다", () => {
  const body = "🎵 https://x.com/show https://t.co/a https://forms.gle/abcd에서 신청";
  const { container } = render(<Viewer extendedAutolinks={parsePromotionLinks} initialValue={body} />);

  expect(container).toHaveTextContent(body);
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "https://x.com/show",
    "https://t.co/a",
    "https://forms.gle/abcd",
  ]);
});

it("괄호, 한글 검색어, 이메일, 마크다운 링크와 인라인 코드를 구분한다", () => {
  const body = "(https://example.org/a(b)) www.example.org/?q=티켓&n=1. info@example.org [예매](http://t.co/a) `https://x.com/code`";
  render(<Viewer extendedAutolinks={parsePromotionLinks} initialValue={body} />);

  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "https://example.org/a(b)",
    "https://www.example.org/?q=티켓&n=1",
    "mailto:info@example.org",
    "http://t.co/a",
  ]);
});
