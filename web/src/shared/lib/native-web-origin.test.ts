import { afterEach, describe, expect, it, vi } from "vitest";

describe("앱 웹 주소", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("개발 빌드는 로컬 웹 서버를 사용한다", async () => {
    vi.stubEnv("EXPO_PUBLIC_WEB_URL", "");
    vi.stubGlobal("__DEV__", true);
    const { WEB_BASE_URL } = await import("../../../../native/src/core/navigation/web-target");
    expect(WEB_BASE_URL).toBe("http://localhost:3000");
  });

  it("운영 빌드는 운영 웹 주소를 사용한다", async () => {
    vi.stubEnv("EXPO_PUBLIC_WEB_URL", "");
    vi.stubGlobal("__DEV__", false);
    const { WEB_BASE_URL } = await import("../../../../native/src/core/navigation/web-target");
    expect(WEB_BASE_URL).toBe("https://app.pungdung.kr");
  });

  it("환경 변수로 웹 주소를 지정할 수 있다", async () => {
    vi.stubEnv("EXPO_PUBLIC_WEB_URL", "http://10.0.2.2:3000");
    vi.stubGlobal("__DEV__", true);
    const { WEB_BASE_URL } = await import("../../../../native/src/core/navigation/web-target");
    expect(WEB_BASE_URL).toBe("http://10.0.2.2:3000");
  });
});
