import { requireOptionalNativeModule } from "expo";
import { Alert, Platform, Share } from "react-native";
import type { ShareContent } from "@pungdung/bridge-contract";

import { session } from "../session";
import { downloadImage } from "./image-library";
import { imageSource } from "./image-save";
import { shareLink, workbookName } from "./share-target";

export const supportsFileShare = !!requireOptionalNativeModule("ExpoSharing") &&
  !!requireOptionalNativeModule("FileSystem");
const workbookMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function fileAction() {
  return new Promise<"save" | "share" | "cancel">(resolve => {
    Alert.alert("신청 내역 내보내기", undefined, [
      { text: "취소", style: "cancel", onPress: () => resolve("cancel") },
      { text: "공유", onPress: () => resolve("share") },
      { text: "파일 저장", onPress: () => resolve("save") },
    ], { cancelable: true, onDismiss: () => resolve("cancel") });
  });
}

async function exportWorkbook(activation: number, name: string, base64: string) {
  const filename = workbookName(name, base64);
  const { Directory, Paths } = await import("expo-file-system");
  if (!session.isActive(activation)) return;
  const action = Platform.OS === "android" ? await fileAction() : "share";
  if (action === "cancel" || !session.isActive(activation)) return;
  if (action === "save") {
    const generation = session.getSnapshot().generation;
    const directory = await Directory.pickDirectoryAsync().catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ERR_PICKER_CANCELLED") return null;
      throw error;
    });
    if (!directory || session.getSnapshot().generation !== generation) return;
    const file = directory.createFile(filename, workbookMime);
    try {
      file.write(base64, { encoding: "base64" });
    } catch (error) {
      file.delete();
      throw error;
    }
    return;
  }

  const sharing = await import("expo-sharing");
  if (!session.isActive(activation)) return;
  const folder = new Directory(Paths.cache, "export-" + Date.now());
  folder.create();
  try {
    const file = folder.createFile(filename, workbookMime);
    file.write(base64, { encoding: "base64" });
    await sharing.shareAsync(file.uri, { mimeType: workbookMime });
  } finally {
    releaseSharedFile(() => folder.delete());
  }
}

function releaseSharedFile(remove: () => void) {
  // Android에서는 공유 대상 앱이 선택기 종료 뒤에도 URI를 읽을 수 있다.
  const cleanup = () => {
    try { remove(); } catch { /* 캐시가 이미 제거된 경우 */ }
  };
  if (Platform.OS === "android") setTimeout(cleanup, 60000);
  else cleanup();
}

let presenting = false;

export async function share(activation: number, content: ShareContent) {
  if (!session.isActive(activation) || presenting) return;
  presenting = true;
  try {
    if (content.kind === "link") {
      const url = shareLink(content.url);
      await Share.share(Platform.OS === "ios" ? { url } : { message: url });
    } else if (content.kind === "workbook") {
      await exportWorkbook(activation, content.name, content.base64);
    } else if (content.kind === "image") {
      const url = imageSource(content.url);
      if (!url) throw new Error("공유할 수 없는 이미지입니다.");
      const sharing = await import("expo-sharing");
      if (!session.isActive(activation)) return;
      const file = await downloadImage(url);
      try {
        if (session.isActive(activation)) await sharing.shareAsync(file.uri);
      } finally {
        releaseSharedFile(file.remove);
      }
    } else {
      throw new Error("공유할 수 없는 형식입니다.");
    }
  } finally {
    presenting = false;
  }
}
