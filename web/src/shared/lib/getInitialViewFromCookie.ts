import { cookies, headers } from "next/headers";

import { ViewType } from "../types";

import { VIEW_TYPE_COOKIE_NAME } from "./view/constants";
import { isViewType } from "./view/isViewType";
import { isWebViewUserAgent } from "./view/isWebViewUserAgent";

const FALLBACK_VIEW: ViewType = "mobile";

/** 서버 컴포넌트에서 view-type 쿠키를 읽어 초기 뷰를 반환합니다. */
export const getInitialViewFromCookie = async (): Promise<ViewType> => {
  const requestHeaders = await headers();
  if (isWebViewUserAgent(requestHeaders.get("user-agent") ?? "")) return "webview";
  const cookieStore = await cookies();
  const cookieValue = cookieStore.get(VIEW_TYPE_COOKIE_NAME)?.value;

  if (!cookieValue || cookieValue === "webview" || !isViewType(cookieValue)) {
    return FALLBACK_VIEW;
  }

  return cookieValue;
};
