import { isIOSLikeBrowser } from "@/shared/lib/view/isIOSLikeBrowser";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

export async function getBrowserLocationPermission() {
  try {
    return await navigator.permissions?.query({ name: "geolocation" });
  } catch {
    return undefined;
  }
}

export function getLocationPermissionGuide() {
  if (getRuntimeEnvironment() === "pwa") {
    if (isIOSLikeBrowser()) {
      return "설정 → 개인정보 보호 및 보안 → 위치 서비스에서 위치 서비스를 켜고, 풍덩이 목록에 있으면 위치 접근을 허용해 주세요.";
    }
    if (/Android/i.test(navigator.userAgent)) {
      return "풍덩을 설치한 브라우저에서 위치 접근을 허용해 주세요. Chrome에서는 설정 → 사이트 설정 → 위치에서 풍덩을 선택해 주세요.";
    }
  }
  return "브라우저의 사이트 설정에서 풍덩의 위치 접근 권한을 허용해 주세요.";
}
