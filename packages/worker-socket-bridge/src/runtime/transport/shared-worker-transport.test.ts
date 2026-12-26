// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { createSharedWorkerName } from "./create-shared-worker-name";
import { SharedWorkerTransport } from "./shared-worker-transport";

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("uses the replacement name after a forced worker shutdown", () => {
  const ports: Array<EventTarget & { start: () => void; close: () => void }> = [];
  const createWorker = vi.fn(function () {
    const port = Object.assign(new EventTarget(), { start: vi.fn(), close: vi.fn() });
    ports.push(port);
    return { port };
  });
  vi.stubGlobal("SharedWorker", createWorker);

  const first = SharedWorkerTransport.create("/socket-worker.js", "chat");
  first.setMessageHandler(() => {});
  ports[0]!.dispatchEvent(new MessageEvent("message", {
    data: { type: "DISCONNECTED", data: { replacementWorkerName: "next" } },
  }));
  const second = SharedWorkerTransport.create("/socket-worker.js", "chat");

  expect(createWorker).toHaveBeenLastCalledWith("/socket-worker.js", { name: "chat:next" });
  first.dispose();
  second.dispose();
  ports.forEach((port) => port.close());
});

it("keeps new tabs on the same receipt-retry capable worker", () => {
  const name = createSharedWorkerName("https://example.com/ws");
  expect(name).toMatch(/^pungdung-socket-v2-/);
  expect(createSharedWorkerName("https://example.com/ws")).toBe(name);
  expect(createSharedWorkerName("https://example.com/other")).not.toBe(name);
});
