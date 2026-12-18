import type { SaveImageResult } from "@pungdung/bridge-contract";

import { WEB_BASE_URL } from "../navigation/web-target";

const IMAGE_ORIGIN = "https://pungmul-s3-bucket.s3.ap-northeast-2.amazonaws.com";

export function imageSource(href: string) {
  const url = new URL(href, WEB_BASE_URL);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const isStaticImage = url.origin === new URL(WEB_BASE_URL).origin &&
    !url.pathname.startsWith("/api/") && /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/i.test(url.pathname);
  if (url.username || url.password || (url.origin !== IMAGE_ORIGIN && !isStaticImage)) return null;
  return url.href;
}

type Permission = { granted: boolean; canAskAgain: boolean };
type ImageLibrary = {
  isActive: (activation: number) => boolean;
  permission: () => Promise<Permission>;
  requestPermission: () => Promise<Permission>;
  download: (url: string) => Promise<{ uri: string; remove: () => void }>;
  save: (uri: string) => Promise<void>;
};

export function createImageSaver(library: ImageLibrary) {
  let busy = false;

  return async function saveImage(activation: number, href: string): Promise<SaveImageResult> {
    if (!library.isActive(activation)) return "inactive";
    if (busy) return "busy";
    busy = true;
    try {
      const url = imageSource(href);
      if (!url) return "failed";
      const permission = await library.permission();
      if (!library.isActive(activation)) return "inactive";
      if (!permission.granted) {
        if (!permission.canAskAgain) return "blocked";
        const requested = await library.requestPermission();
        if (!library.isActive(activation)) return "inactive";
        if (!requested.granted) return "denied";
      }

      const file = await library.download(url);
      try {
        if (!library.isActive(activation)) return "inactive";
        await library.save(file.uri);
        return "saved";
      } finally {
        try {
          file.remove();
        } catch {
          // 이미 저장된 사진을 다시 저장하도록 안내하지 않는다.
        }
      }
    } catch {
      return "failed";
    } finally {
      busy = false;
    }
  };
}
