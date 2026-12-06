import type { CommandEnvelope, ResponseEnvelope } from "../../protocol";
import type { WorkerTransport } from "../types";

const SHARED_WORKER_URL = "/socket-worker.js";
export const SHARED_WORKER_GENERATION_KEY = "pungdung:socket-worker-generation";

export class SharedWorkerTransport implements WorkerTransport {
  readonly mode = "shared" as const;
  private messageListener: ((event: MessageEvent) => void) | null = null;

  constructor(private readonly sharedWorker: SharedWorker) {
    this.sharedWorker.port.start();
  }

  static create(
    url: string = SHARED_WORKER_URL,
    name?: string
  ): SharedWorkerTransport {
    let generation: string | null = null;
    try { generation = localStorage.getItem(SHARED_WORKER_GENERATION_KEY); } catch {}
    const workerName = generation ? `${name ?? ""}:${generation}` : name;
    const worker = workerName
      ? new SharedWorker(url, { name: workerName })
      : new SharedWorker(url);

    return new SharedWorkerTransport(worker);
  }

  postMessage(message: CommandEnvelope): void {
    this.sharedWorker.port.postMessage(message);
  }

  setMessageHandler(handler: (response: ResponseEnvelope) => void): void {
    this.clearMessageHandler();
    this.messageListener = (event: MessageEvent) => {
      const data: unknown = event.data?.data;
      if (event.data?.type === "DISCONNECTED" && data && typeof data === "object" &&
          "replacementWorkerName" in data && typeof data.replacementWorkerName === "string") {
        try { localStorage.setItem(SHARED_WORKER_GENERATION_KEY, data.replacementWorkerName); } catch {}
      }
      handler(event.data as ResponseEnvelope);
    };
    this.sharedWorker.port.addEventListener("message", this.messageListener);
  }

  dispose(): void {
    this.clearMessageHandler();
    this.sharedWorker.port.close();
  }

  private clearMessageHandler(): void {
    if (!this.messageListener) {
      return;
    }
    this.sharedWorker.port.removeEventListener("message", this.messageListener);
    this.messageListener = null;
  }
}
