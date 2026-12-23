import { useState } from "react";

import { downloadRemoteImage } from "@/shared/lib/download-remote-image";
import { openNativeAppSettings } from "@/shared/lib/native-app-info";
import { Alert, Toast } from "@/shared/store";

async function openSettings() {
  if (await openNativeAppSettings() !== "done") {
    Toast.show({ type: "error", message: "기기 설정에서 풍덩의 사진 저장 권한을 허용해 주세요." });
  }
}

export function useImageDownload() {
  const [downloading, setDownloading] = useState(false);

  async function download(url: string, filename: string) {
    if (downloading) return;
    setDownloading(true);
    try {
      const result = await downloadRemoteImage({ url, filename });
      if (result === "saved") {
        Toast.show({ message: "사진을 저장했어요." });
      } else if (result === "blocked") {
        Alert.confirm({
          title: "사진 저장 권한이 필요해요",
          message: "설정에서 사진 저장을 허용한 뒤 다시 저장해 주세요.",
          confirmText: "설정으로 이동",
          cancelText: "취소",
          onConfirm: () => void openSettings(),
        });
      } else if (result === "denied") {
        Toast.show({ message: "사진 저장 권한을 허용하지 않아 저장하지 않았어요." });
      } else if (result === "failed") {
        Toast.show({ type: "error", message: "사진을 저장하지 못했어요. 다시 시도해 주세요." });
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      Toast.show({ type: "error", message: "사진을 내려받지 못했어요. 다시 시도해 주세요." });
    } finally {
      setDownloading(false);
    }
  }

  return { downloading, download };
}
