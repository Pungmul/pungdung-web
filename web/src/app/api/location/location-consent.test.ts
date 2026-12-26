import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ACCOUNT_HEADER, accountHash } from "@/core/api/account-context";
import { fetchWithRefresh } from "@/core/api/server/fetchWithRefresh";

import { POST as upload } from "./route";
import { POST as create } from "../lightning/create/route";
import { POST as join } from "../lightning/join/route";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => jar.has(name) ? { value: jar.get(name) } : undefined,
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));

const upstream = vi.fn();
const token = (sub: string) => "test." + Buffer.from(JSON.stringify({ sub })).toString("base64url") + ".test";
const success = () => Response.json({ code: "OK", response: null, message: "", isSuccess: true });

function request(account: string | null, signal?: AbortSignal) {
  const headers = new Headers();
  if (account) headers.set(ACCOUNT_HEADER, accountHash(account));
  return new Request("https://local.test/api/location", {
    method: "POST",
    headers,
    signal: signal ?? null,
    body: JSON.stringify({ latitude: 37, longitude: 127 }),
  });
}

beforeEach(() => {
  jar.set("accessToken", token("alice"));
  jar.set("refreshToken", token("alice"));
  vi.stubGlobal("fetch", upstream);
});

afterEach(() => {
  vi.unstubAllGlobals();
  upstream.mockReset();
  jar.clear();
});

it.each([["좌표 전송", upload], ["생성", create], ["참여", join]] as const)(
  "%s 시 계정이 다르거나 누락되면 전송을 막고 같은 계정만 허용한다",
  async (_, post) => {
    for (const account of ["bob", null]) {
      const response = await post(request(account));
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "ACCOUNT_MISMATCH" });
    }
    expect(upstream).not.toHaveBeenCalled();
    upstream.mockResolvedValueOnce(success());
    const req = request("alice");
    expect((await post(req)).status).toBe(200);
    const init = upstream.mock.calls[0]?.[1];
    expect(init.signal).toBe(req.signal);
    expect(init.headers).not.toHaveProperty(ACCOUNT_HEADER);
    expect(init).not.toHaveProperty("expectedAccountHash");
  }
);

it("만료된 세션에서 갱신 쿠키의 계정이 다르면 재발급도 시도하지 않는다", async () => {
  jar.delete("accessToken");
  jar.set("refreshToken", token("bob"));
  expect((await upload(request("alice"))).status).toBe(409);
  expect(upstream).not.toHaveBeenCalled();
});

it("인증 갱신으로 계정이 달라지면 새 좌표 요청이나 쿠키 변경을 하지 않는다", async () => {
  upstream.mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ response: { accessToken: token("bob") } }));
  expect((await upload(request("alice"))).status).toBe(409);
  expect(upstream).toHaveBeenCalledTimes(2);
  expect(jar.get("accessToken")).toBe(token("alice"));
});

it.each([0, 401, 403])("토큰 갱신 중 이탈하면 좌표를 전송하거나 재시도하지 않는다 (%i)", async status => {
  const controller = new AbortController();
  if (status) upstream.mockResolvedValueOnce(new Response(null, { status }));
  else jar.delete("accessToken");
  const req = request("alice", controller.signal);
  upstream.mockImplementationOnce(async (url, init) => {
    expect(url).toContain("/api/member/refresh");
    expect(init.signal).toBe(req.signal);
    controller.abort();
    return Response.json({ response: { accessToken: token("alice") } });
  });
  expect((await upload(req)).status).toBe(499);
  expect(upstream).toHaveBeenCalledTimes(status ? 2 : 1);
});

it("동일 계정으로 인증이 갱신되면 원래 요청을 다시 전송한다", async () => {
  upstream.mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ response: { accessToken: token("alice") } }))
    .mockResolvedValueOnce(success());
  expect((await upload(request("alice"))).status).toBe(200);
  expect(upstream).toHaveBeenCalledTimes(3);
});

it("계정 비교를 사용하지 않는 기존 프록시는 계속 동작한다", async () => {
  jar.set("accessToken", "opaque");
  upstream.mockResolvedValueOnce(success());
  expect((await fetchWithRefresh("https://local.test/other")).status).toBe(200);
});
