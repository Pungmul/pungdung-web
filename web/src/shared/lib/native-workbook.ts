import { MAX_WORKBOOK_BYTES } from "@pungdung/bridge-contract";

import { runDeviceAction } from "./native-app-info";
import { getNativePort } from "./native-port";

export async function exportNativeWorkbook(blob: Blob, name: string, activation?: number) {
  if (!getNativePort()) return false;
  if (blob.size > MAX_WORKBOOK_BYTES) throw new Error("앱 내보내기 용량을 초과했습니다.");
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  if (activation !== window.__pungdungActivation) return true;
  const result = await runDeviceAction({ kind: "workbook", name, base64 });
  if (result === "failed") throw new Error("신청 내역을 내보낼 수 없습니다.");
  return result === "done";
}
