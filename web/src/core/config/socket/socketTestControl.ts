import type { ResponseEnvelope } from "@pungdung/worker-socket-bridge/protocol";
import type { SocketRuntime } from "@pungdung/worker-socket-bridge/runtime";

export function createSocketTestControl() {
  let blocked = false;
  const active = new Set<() => void>();

  return {
    setBlocked(value: boolean) {
      blocked = value;
      if (value) {
        for (const close of [...active]) close();
      }
    },
    wrapRuntime(runtime: SocketRuntime): SocketRuntime {
      let handler: ((response: ResponseEnvelope) => void) | undefined;
      let disposed = false;
      const close = () => {
        if (disposed) return;
        handler?.({
          type: "CONNECTION_STATE",
          data: { phase: "disconnected", isConnected: false },
        });
        disposed = true;
        active.delete(close);
        runtime.dispose();
      };
      active.add(close);
      return {
        mode: runtime.mode,
        dispatch(envelope) {
          if (blocked || disposed) {
            const commandId = envelope.commandId;
            if (commandId) {
              queueMicrotask(() =>
                handler?.({ type: "ERROR", commandId, error: "테스트 소켓 차단" }),
              );
            }
            return { cancelled: [] };
          }
          return runtime.dispatch(envelope);
        },
        setMessageHandler(next) {
          handler = next;
          if (!disposed) {
            runtime.setMessageHandler((response) => {
              if (!disposed && !blocked) handler?.(response);
            });
          }
        },
        dispose() {
          if (disposed) return;
          disposed = true;
          active.delete(close);
          runtime.dispose();
        },
      };
    },
  };
}

export const socketTestControl = createSocketTestControl();
