import { afterEach, describe, expect, it, vi } from "vitest";

describe("실제 웹뷰 브리지 연결", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    Reflect.deleteProperty(window, "__bridgeMethods__");
    Reflect.deleteProperty(window, "nativeEmitter");
    Reflect.deleteProperty(window, "nativeEmitterMap");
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
