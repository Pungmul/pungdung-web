import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import SockJS from "sockjs";

const e2eDirectory = path.dirname(fileURLToPath(import.meta.url));
const packageDirectory = path.resolve(e2eDirectory, "..");
const topic = "/topic/e2e";

function createDeferred() {
  let resolve = () => {};
  const promise = new Promise((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

function createStompFrame(command, headers, body = "") {
  const serializedHeaders = Object.entries(headers)
    .map(([key, value]) => `${key}:${value}`)
    .join("\n");

  return `${command}\n${serializedHeaders}\n\n${body}\0`;
}

async function buildBrowserAssets() {
  const buildWorker = (file) => build({
    entryPoints: [path.join(packageDirectory, "workers", file)],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2020",
    define: { global: "globalThis" },
    write: false,
  });
  const workerBuild = await buildWorker("socket-worker.ts");
  const dedicatedBuild = await buildWorker("dedicated-worker.ts");
  const clientBuild = await build({
    entryPoints: [path.join(e2eDirectory, "browser-entry.ts")],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2020",
    define: { global: "globalThis" },
    write: false,
  });

  return new Map([
    ["/dedicated-worker.js", dedicatedBuild.outputFiles[0].text],
    ["/socket-worker.js", workerBuild.outputFiles[0].text],
    ["/socket-bridge-e2e.js", clientBuild.outputFiles[0].text],
  ]);
}

async function createStompFixture({ dropFirstReceipt = false } = {}) {
  const assets = await buildBrowserAssets();
  const subscribed = createDeferred();
  let socketConnection = null;
  let subscriptionId = null;
  const active = new Set();
  const frames = [];

  const server = createServer((request, response) => {
    const asset = assets.get(request.url ?? "");
    if (asset) {
      response.writeHead(200, { "content-type": "application/javascript" });
      response.end(asset);
      return;
    }

    if (request.url === "/") {
      response.writeHead(200, { "content-type": "text/html" });
      response.end('<script src="/socket-bridge-e2e.js"></script>');
      return;
    }

    response.writeHead(404).end();
  });
  // 실제 socket bridge와 같은 SockJS 경로에서 필요한 STOMP 프레임만 처리
  const sockjs = SockJS.createServer({ prefix: "/socket" });

  sockjs.on("connection", (connection) => {
    socketConnection = connection;
    frames.push("connect");
    connection.on("data", (rawFrame) => {
      function acknowledgeReceipt() {
        const receiptId = rawFrame.match(/\nreceipt:([^\n]+)/)?.[1];
        if (receiptId) {
          connection.write(createStompFrame("RECEIPT", { "receipt-id": receiptId }));
        }
      }

      if (rawFrame.startsWith("CONNECT\n")) {
        connection.write(createStompFrame("CONNECTED", { version: "1.2" }));
        return;
      }

      if (rawFrame.startsWith("SUBSCRIBE\n") && rawFrame.includes(`destination:${topic}`)) {
        // MESSAGE를 어느 구독 콜백으로 보낼지 서버가 subscription id를 보관
        subscriptionId = rawFrame.match(/\nid:([^\n]+)/)?.[1] ?? null;
        active.add(subscriptionId);
        frames.push("subscribe:" + active.size);
        if (dropFirstReceipt) {
          dropFirstReceipt = false;
          return;
        }
        acknowledgeReceipt();
        subscribed.resolve();
        return;
      }

      if (rawFrame.startsWith("UNSUBSCRIBE\n")) {
        active.delete(rawFrame.match(/\nid:([^\n]+)/)?.[1]);
        frames.push("unsubscribe:" + active.size);
        return;
      }

      if (rawFrame.startsWith("DISCONNECT\n")) {
        acknowledgeReceipt();
        connection.close();
      }
    });
  });
  sockjs.installHandlers(server, { prefix: "/socket" });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to resolve the STOMP fixture address");
  }

  const origin = `http://127.0.0.1:${address.port}`;
  return {
    origin,
    frames,
    socketUrl: `${origin}/socket`,
    publish(message) {
      if (!socketConnection) {
        throw new Error("STOMP client is not connected");
      }
      if (!subscriptionId) {
        throw new Error("STOMP client has not subscribed to the test topic");
      }
      const body = JSON.stringify(message);
      socketConnection.write(
        createStompFrame(
          "MESSAGE",
          {
            destination: topic,
            subscription: subscriptionId,
            "content-type": "application/json",
            "content-length": String(Buffer.byteLength(body)),
          },
          body
        )
      );
    },
    waitForSubscription: () => subscribed.promise,
    close() {
      socketConnection?.close();
      return closeServer(server);
    },
  };
}

function closeServer(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeAllConnections();
  });
}

test.describe("SharedWorker 소켓 브릿지", () => {
  let fixture;

  test.beforeAll(async () => {
    fixture = await createStompFixture();
  });

  test.afterAll(async () => {
    await fixture.close();
  });

  test("STOMP MESSAGE를 SocketManager 구독 콜백까지 전달한다", async ({ page }) => {
    await page.goto(fixture.origin);

    const runtimeMode = await page.evaluate((socketUrl) => {
      return window.socketBridgeE2e.connectAndSubscribe(socketUrl);
    }, fixture.socketUrl);
    expect(runtimeMode).toBe("shared");

    await fixture.waitForSubscription();
    fixture.publish({ id: "message-1", text: "hello from STOMP" });

    await expect.poll(() =>
      page.evaluate(() => window.socketBridgeE2e.getReceivedMessages())
    ).toEqual([{ id: "message-1", text: "hello from STOMP" }]);

    await page.evaluate(() => window.socketBridgeE2e.disconnect());
  });
});

for (const mode of ["shared", "dedicated"]) {
  test(`${mode} 워커에서 첫 RECEIPT가 누락되면 이전 구독을 해제하고 한 번만 수신한다`, async ({ context, page }) => {
    const server = await createStompFixture({ dropFirstReceipt: true });
    const pages = mode === "shared" ? [page, await context.newPage()] : [page];
    try {
      await Promise.all(pages.map(async (tab) => {
        await tab.goto(server.origin);
        const runtime = await tab.evaluate(([url, runtimeMode]) =>
          window.socketBridgeE2e.connectAndSubscribe(url, runtimeMode), [server.socketUrl, mode]);
        expect(runtime).toBe(mode);
      }));
      await expect.poll(() => server.frames, { timeout: 10_000 }).toEqual([
        "connect", "subscribe:1", "unsubscribe:0", "subscribe:1",
      ]);
      server.publish({ id: "after-retry" });
      for (const tab of pages) {
        await expect.poll(() => tab.evaluate(() => window.socketBridgeE2e.getReceivedMessages()))
          .toEqual([{ id: "after-retry" }]);
      }
    } finally {
      await test.step("워커 연결과 로컬 서버 종료", async () => {
        try {
          for (const tab of pages) {
            if (!tab.isClosed()) await tab.evaluate(() => window.socketBridgeE2e?.disconnect());
          }
        } finally {
          await server.close();
        }
      });
    }
  });
}
