import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("실제 웹뷰 브리지 연결", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
    delete window.__pungdungActivation;
    delete window.__pungdungBoardCursor;
    delete window.__pungdungBoardRevision;
    Reflect.deleteProperty(window, "__bridgeMethods__");
    Reflect.deleteProperty(window, "nativeEmitter");
    Reflect.deleteProperty(window, "nativeEmitterMap");
  });

  it("게시글 변경을 현재 화면 번호와 함께 전달하고 다른 화면은 자기 번호 이후의 이력을 읽는다", async () => {
    const change = { kind: "updated", postId: 42 } as const;
    const requests: unknown[] = [];
    Reflect.set(window, "__bridgeMethods__", ["getAppInfo", "recordBoardChange", "readBoardChanges"]);
    vi.stubGlobal("ReactNativeWebView", {
      postMessage(message: string) {
        const request = JSON.parse(message);
        if (request.type !== "bridge") return;
        const { method, eventId, args } = request.body;
        requests.push([method, args]);
        const emitter = Reflect.get(window, "nativeEmitterMap")[request.bridgeId];
        const event = `${method}-${eventId}`;
        if (method === "getAppInfo") emitter.emit(event, { bridgeVersion: 9, capabilities: { boardChanges: true } });
        if (method === "recordBoardChange") emitter.emit(event, 3);
        if (method === "readBoardChanges") emitter.emit(event, [change]);
      },
    });
    const { recordNativeBoardChange, readNativeBoardChanges } = await import("./native-app-info");
    window.__pungdungActivation = 6;
    window.__pungdungBoardCursor = 2;
    await expect(recordNativeBoardChange(change)).resolves.toBe(true);
    expect(window.__pungdungBoardCursor).toBe(3);
    window.__pungdungActivation = 7;
    window.__pungdungBoardCursor = 2;
    await expect(readNativeBoardChanges(7, 2)).resolves.toEqual([change]);
    expect(requests).toEqual([
      ["getAppInfo", []], ["recordBoardChange", [6, change]], ["readBoardChanges", [7, 2]],
    ]);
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
