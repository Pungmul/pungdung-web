import { requireOptionalNativeModule } from "expo";
import { fetch } from "expo/fetch";

import { getImageSavePermission, requestImageSavePermission } from "../../permission/image-save";
import { session } from "../session";
import { createImageSaver } from "./image-save";

export const supportsImageSave = !!requireOptionalNativeModule("ExpoMediaLibraryNext") &&
  !!requireOptionalNativeModule("FileSystem");

const extensions = new Map([
  ["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"],
  ["image/gif", "gif"], ["image/avif", "avif"], ["image/bmp", "bmp"],
  ["image/heic", "heic"], ["image/heif", "heif"], ["image/tiff", "tiff"],
]);

export async function downloadImage(url: string) {
  const { File, Paths } = await import("expo-file-system");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url, { credentials: "omit", redirect: "error", signal: controller.signal });
    const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    const extension = mime && extensions.get(mime);
    if (!response.ok || !extension || !response.body) throw new Error("저장할 수 없는 이미지입니다.");
    const file = new File(Paths.cache, `pungdung-${Date.now()}.${extension}`);
    file.create();
    const remove = () => { if (file.exists) file.delete(); };
    try {
      await response.body.pipeTo(file.writableStream());
      return { uri: file.uri, remove };
    } catch (error) {
      remove();
      throw error;
    }
  } finally {
    clearTimeout(timeout);
  }
}

export const saveImage = createImageSaver({
  isActive: session.isActive,
  permission: getImageSavePermission,
  requestPermission: requestImageSavePermission,
  download: downloadImage,
  async save(uri) {
    const { Asset } = await import("expo-media-library");
    await Asset.create(uri);
  },
});
