import type { MapDestination } from "@pungdung/bridge-contract";

export function mapUrls({ provider, title, latitude, longitude }: MapDestination, appId: string) {
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180 || typeof title !== "string") {
    throw new Error("올바른 위치가 아닙니다.");
  }
  const name = encodeURIComponent(title.trim().slice(0, 200) || "위치");
  if (provider === "naver") {
    return {
      app: `nmap://place?lat=${latitude}&lng=${longitude}&name=${name}&appname=${encodeURIComponent(appId)}`,
      web: `https://map.naver.com/p?title=${name}&lng=${longitude}&lat=${latitude}&zoom=18`,
    };
  }
  if (provider === "kakao") {
    return {
      app: `kakaomap://look?p=${latitude},${longitude}`,
      web: `https://map.kakao.com/link/map/${name},${latitude},${longitude}`,
    };
  }
  throw new Error("지원하지 않는 지도입니다.");
}
