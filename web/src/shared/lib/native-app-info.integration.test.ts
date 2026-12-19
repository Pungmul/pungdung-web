import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("실제 웹뷰 브리지 연결", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
    Reflect.deleteProperty(window, "__bridgeMethods__");
    Reflect.deleteProperty(window, "nativeEmitter");
    Reflect.deleteProperty(window, "nativeEmitterMap");
  });

  it("앱 설정 열기 응답이 화면 이동 제한 시간보다 늦어도 성공으로 처리한다", async () => {
    vi.useFakeTimers();
    Reflect.set(window, "__bridgeMethods__", ["getAppInfo", "openAppSettings"]);
    vi.stubGlobal("ReactNativeWebView", {
      postMessage(message: string) {
        const request = JSON.parse(message);
        if (request.type !== "bridge") return;
        const { method, eventId } = request.body;
        const emitter = Reflect.get(window, "nativeEmitterMap")[request.bridgeId];
        const event = `${method}-${eventId}`;
        if (method === "getAppInfo") {
          emitter.emit(event, { capabilities: { appSettings: true } });
        } else if (method === "openAppSettings") {
          setTimeout(() => emitter.emit(event), 3000);
        }
      },
    });
    const { openNativeAppSettings } = await import("./native-app-info");
    const result = openNativeAppSettings();
    await vi.advanceTimersByTimeAsync(3000);
    await expect(result).resolves.toBe("done");
  });

  it("실제 브리지가 응답을 받지 못하면 제한 시간에 이동 실패를 반환한다", async () => {
    vi.useFakeTimers();
    Reflect.set(window, "__bridgeMethods__", ["openUrl"]);
    const postMessage = vi.fn();
    vi.stubGlobal("ReactNativeWebView", { postMessage });
    const { openNativeUrl } = await import("./native-app-info");
    const result = openNativeUrl("/board/main");
    await vi.advanceTimersByTimeAsync(2000);
    await expect(result).resolves.toBe("failed");
    expect(postMessage.mock.calls.filter(([value]) => JSON.parse(value).type === "bridge")).toHaveLength(1);
  });

  it("준비된 브리지로 이동, 교체와 뒤로 가기를 요청한다", async () => {
    const requests: { method: string; args: unknown[] }[] = [];
    Reflect.set(window, "__bridgeMethods__", ["openUrl", "replaceUrl", "goBack"]);
    vi.stubGlobal("ReactNativeWebView", {
      postMessage(message: string) {
        const request = JSON.parse(message);
        if (request.type !== "bridge") return;
        requests.push({ method: request.body.method, args: request.body.args });
        const emitters = Reflect.get(window, "nativeEmitterMap");
        emitters[request.bridgeId].emit(`${request.body.method}-${request.body.eventId}`);
      },
    });
    const { openNativeUrl, replaceNativeUrl, goBackInNative } = await import("./native-app-info");

    await expect(openNativeUrl("/chats/r/test")).resolves.toBe("done");
    await expect(replaceNativeUrl("/chats/r/next")).resolves.toBe("done");
    await expect(goBackInNative()).resolves.toBe("done");
    expect(requests).toEqual([
      { method: "openUrl", args: ["/chats/r/test"] },
      { method: "replaceUrl", args: ["/chats/r/next"] },
      { method: "goBack", args: [] },
    ]);
  });
});
