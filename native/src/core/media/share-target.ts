import { MAX_WORKBOOK_BYTES } from "@pungdung/bridge-contract";

import { isTransientTarget, resolveWebTarget } from "../navigation/web-target";

export function shareLink(href: string) {
  const target = resolveWebTarget(href);
  if (!target || isTransientTarget(target)) throw new Error("공유할 수 없는 링크입니다.");
  return new URL(target, "https://app.pungdung.kr").href;
}

export function workbookName(name: string, base64: string) {
  if (typeof base64 !== "string" || base64.length > Math.ceil(MAX_WORKBOOK_BYTES / 3) * 4 ||
      base64.length % 4 !== 0 || !base64.startsWith("UEsDB") || !/^[a-zA-Z0-9+/]+={0,2}$/.test(base64)) {
    throw new Error("지원하지 않는 엑셀 파일입니다.");
  }
  const title = name.replace(/\.xlsx$/i, "").replace(/[^\p{L}\p{N}_ -]/gu, "_").trim();
  return (title.slice(-70) || "신청내역") + ".xlsx";
}
