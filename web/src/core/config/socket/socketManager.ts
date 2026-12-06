import {
  type CreateSocketManagerOptions,
  SocketManager,
} from "@pungdung/worker-socket-bridge";

import { observeChatRecoveryRuntime } from "@/core/dev/chat-recovery-test/observe-chat-recovery-runtime";

import { isE2ERuntime } from "./e2eRuntime";
import { defaultSocketUrl } from "./socketConnect";
import { socketTestControl } from "./socketTestControl";

/** SocketManager 기본 옵션. 앱/환경별로 이 파일에서 조정한다. */
export const defaultSocketManagerOptions = {
  commandTimeoutMs: 30_000,
  graceMs: 30_000,
  maxMessagesPerTopic: 100,
  messageInactivityProbeMs: 3 * 60_000,
  basePath: "/",
  sharedWorkerFile: "socket-worker.js",
  dedicatedWorkerFile: "dedicated-worker.js",
} satisfies CreateSocketManagerOptions;

export function makeSocketManager() {
  const isStandalone =
    typeof window !== "undefined" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const options: CreateSocketManagerOptions = process.env.NEXT_PUBLIC_SOCKET_TEST === "1"
    ? {
        ...defaultSocketManagerOptions,
        fallbackChain: typeof Worker !== "undefined" ? ["dedicated"] : ["main-thread"],
        wrapRuntime: (runtime) =>
          observeChatRecoveryRuntime(socketTestControl.wrapRuntime(runtime)),
      }
    : isE2ERuntime()
    ? {
        ...defaultSocketManagerOptions,
        // SharedWorker WS는 Playwright가 인터셉트하지 못하므로 E2E만 main-thread 고정
        fallbackChain: ["main-thread"],
      }
    : isStandalone
      ? {
          ...defaultSocketManagerOptions,
          fallbackChain:
            typeof Worker !== "undefined"
              ? ["dedicated", "main-thread"]
              : ["main-thread"],
        }
      : defaultSocketManagerOptions;

  return new SocketManager(options);
}

let browserSocketManager: SocketManager | undefined;

export function getSocketManager() {
  if (typeof window === "undefined") {
    throw new Error("getSocketManager() must only be called in the browser");
  }

  if (!browserSocketManager) {
    browserSocketManager = makeSocketManager();
  }

  return browserSocketManager;
}

export async function disconnectSocketManager(forceLogout = false) {
  if (forceLogout && typeof window !== "undefined") {
    await getSocketManager().disconnect(true, { url: defaultSocketUrl });
  } else if (browserSocketManager) {
    await browserSocketManager.disconnect();
  }
}

export type { CreateSocketManagerOptions, SocketManager };
