import { afterEach, describe, expect, it, vi } from "vitest";
import { getRuntimeEnvironment } from "./isWebViewUserAgent";
import { registerAppServiceWorker } from "../app-service-worker";

afterEach(() => vi.unstubAllGlobals());

describe("풍덩 실행 환경", () => {
  it("브리지 준비 전에도 앱은 서비스 워커를 등록하지 않는다", async () => {
    const register = vi.fn();
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp", serviceWorker: { register } });
    expect(getRuntimeEnvironment()).toBe("webview");
    expect(await registerAppServiceWorker()).toBeNull();
    expect(register).not.toHaveBeenCalled();
  });
  it("타사 인앱 브라우저에서는 웹 기능을 유지한다", () => {
    vi.stubGlobal("navigator", { userAgent: "Android wv WebView" });
    expect(getRuntimeEnvironment()).toBe("browser");
  });
  it("설치된 웹 앱은 PWA로 판별한다", () => {
    vi.stubGlobal("navigator", { userAgent: "Mobile Safari", standalone: true });
    expect(getRuntimeEnvironment()).toBe("pwa");
  });
});
