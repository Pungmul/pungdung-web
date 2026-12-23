export type Update = { required: boolean; latest: string; store: string };

type Version = [number, number, number];

function version(value: unknown): Version {
  if (typeof value !== "string" || !/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(value)) {
    throw new Error("앱 버전 형식을 확인해 주세요.");
  }
  const [major, minor, patch] = value.split(".");
  return [Number(major), Number(minor), Number(patch)];
}

function compare(a: Version, b: Version) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

export function checkUpdate(platform: string, installed: string, data: unknown): Update | null {
  if (!data || typeof data !== "object" || !("minimum" in data) ||
      !("latest" in data) || !("storeId" in data) || typeof data.latest !== "string" ||
      typeof data.storeId !== "string") throw new Error("앱 정책을 확인할 수 없습니다.");
  const { latest, storeId } = data;
  const min = version(data.minimum);
  const current = version(installed);
  const recommended = version(latest);
  if (compare(min, recommended) > 0) throw new Error("최소 버전이 권장 버전보다 높습니다.");
  const ios = platform === "ios";
  if (!(ios ? /^\d{1,15}$/.test(storeId) : platform === "android" && /^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/.test(storeId))) {
    throw new Error("스토어 주소를 확인할 수 없습니다.");
  }
  if (compare(current, recommended) >= 0) return null;
  return {
    required: compare(current, min) < 0,
    latest,
    store: ios ? "https://apps.apple.com/app/id" + storeId : "https://play.google.com/store/apps/details?id=" + storeId,
  };
}
