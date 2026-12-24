import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PostList } from "./PostList";
import { PostWithCategoryNameList } from "./PostWithCategoryNameList";

vi.mock("@/shared/components", () => ({ ListEmptyView: () => null }));
vi.mock("../ui/PostBox", () => ({ PostBox: () => null }));
vi.mock("../ui/PostBoxWithCategory", () => ({ PostBoxWithCategory: () => null }));
vi.mock("../ui/PostBoxSkeleton", () => ({ PostBoxSkeleton: () => null }));

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([PostList, PostWithCategoryNameList])("%s는 로딩 중과 마지막 페이지에서 관찰을 중단한다", (List) => {
  const observe = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    observe = observe;
    disconnect = disconnect;
  });

  const posts = [{
    postId: 1, title: "", content: "", thumbnail: null, imageNum: 0, viewCount: 0,
    likedNum: 0, commentNum: 0, timeSincePosted: 0, timeSincePostedText: "",
    author: "", categoryName: "",
  }];
  const props = { posts, onLoadMore: vi.fn(), isLoading: false, hasNextPage: true, pageCount: 1, isLoadMoreError: false };
  const { rerender } = render(<List {...props} />);
  expect(observe).toHaveBeenCalledTimes(1);

  rerender(<List {...props} isLoading />);
  expect(disconnect).toHaveBeenCalledTimes(1);

  rerender(<List {...props} hasNextPage={false} />);
  expect(observe).toHaveBeenCalledTimes(1);

  rerender(<List {...props} />);
  expect(observe).toHaveBeenCalledTimes(2);
});
