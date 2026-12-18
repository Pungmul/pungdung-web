import { afterEach, expect, it, vi } from "vitest";

import { checkUpdate } from "../../../../native/src/core/update-policy";
import { GET as apple } from "../../app/.well-known/apple-app-site-association/route";
import { GET as android } from "../../app/.well-known/assetlinks.json/route";
import { GET as policy } from "../../app/api/native/version/route";

afterEach(() => vi.unstubAllEnvs());

it("출시 정책이 없으면 업데이트 안내를 띄우지 않는다", () => {
  vi.stubEnv("IOS_MIN_VERSION", undefined);
  vi.stubEnv("IOS_LATEST_VERSION", undefined);
  expect(policy(new Request("https://example.com?platform=ios")).status).toBe(204);
});

it("최소 버전 미만만 강제하고 권장 버전은 숫자 단위로 비교한다", async () => {
  vi.stubEnv("IOS_MIN_VERSION", "1.9.0");
  vi.stubEnv("IOS_LATEST_VERSION", "1.10.0");
  vi.stubEnv("IOS_APP_STORE_ID", "12345");
  const data = await policy(new Request("https://example.com?platform=ios")).json();
  expect(checkUpdate("ios", "1.8.9", data)).toMatchObject({ required: true, store: "https://apps.apple.com/app/id12345" });
  expect(checkUpdate("ios", "1.9.0", data)?.required).toBe(false);
  expect(checkUpdate("ios", "1.10.0", data)).toBeNull();
  expect(checkUpdate("android", "1.8.0", { ...data, storeId: "kr.test.app" })?.store).toBe("https://play.google.com/store/apps/details?id=kr.test.app");
  expect(() => checkUpdate("ios", "1.9.0", { ...data, storeId: "https://external.example" })).toThrow();
  expect(() => checkUpdate("ios", "1.9.0", { ...data, latest: "1.8.0" })).toThrow();
  expect(() => checkUpdate("ios", "1.9.0", { ...data, minimum: "1.9" })).toThrow();
});

it("앱 연결 서명이 없거나 잘못되면 공개하지 않고 플랫폼별 유효한 설정만 반환한다", async () => {
  vi.stubEnv("IOS_APP_ID_PREFIX", undefined);
  vi.stubEnv("ANDROID_SHA256_CERT_FINGERPRINTS", "invalid");
  expect(apple().status).toBe(404);
  expect(android().status).toBe(404);
  vi.stubEnv("IOS_APP_ID_PREFIX", "ABCDEFGHIJ");
  vi.stubEnv("IOS_BUNDLE_ID", "kr.example.app");
  vi.stubEnv("ANDROID_PACKAGE", "kr.example.app");
  vi.stubEnv("ANDROID_SHA256_CERT_FINGERPRINTS", "AB:".repeat(31) + "AB");
  expect((await apple().json()).applinks.details[0].appID).toBe("ABCDEFGHIJ.kr.example.app");
  expect((await android().json())[0].target.package_name).toBe("kr.example.app");
});
