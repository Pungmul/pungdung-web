import sha256 from "crypto-js/sha256";
import { beforeEach, expect, it, vi } from "vitest";

import { canUseLocation, saveLocationPaused, hasLocationConsent, refreshConsent, saveLocationConsent, saveLocationSharingConsent } from "./consent";

const username = "alice@example.org";
const key = "pungdung:location-terms:1:" + sha256(username).toString();

beforeEach(() => {
  localStorage.clear();
  refreshConsent();
});

it("기존 동의 일시를 보존하고 철회 및 재동의를 계정별로 기록한다", () => {
  const at = "2026-12-20T00:00:00.000Z";
  localStorage.setItem(key, at);
  refreshConsent(username);
  expect(hasLocationConsent()).toBe(true);
  expect(saveLocationConsent(username, false)).toBe(true);
  refreshConsent(username);
  expect(hasLocationConsent()).toBe(false);
  expect(saveLocationConsent(username, true)).toBe(true);
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([
    { action: "agreed", at },
    { action: "withdrawn", at: expect.any(String) },
    { action: "agreed", at: expect.any(String) },
  ]);
  refreshConsent("bob");
  expect(hasLocationConsent()).toBe(false);
  refreshConsent(username);
  expect(hasLocationConsent()).toBe(true);
});

it("건별 동의는 매번 따로 기록하고 이용 동의 철회 후에는 차단한다", () => {
  saveLocationConsent(username, true);
  expect(saveLocationSharingConsent(username)).toBe(true);
  expect(saveLocationSharingConsent(username)).toBe(true);
  const keys = Object.keys(localStorage).filter((name) => name.startsWith(key + ":sharing:"));
  expect(keys).toHaveLength(2);
  expect(JSON.stringify(localStorage)).not.toContain(username);
  saveLocationConsent(username, false);
  expect(saveLocationSharingConsent(username)).toBe(false);
  refreshConsent(username);
  expect(hasLocationConsent()).toBe(false);
});

it("손상된 기록은 동의로 인정하지 않고 저장 실패 시에도 철회한다", () => {
  localStorage.setItem(key, "broken");
  refreshConsent(username);
  expect(hasLocationConsent()).toBe(false);
  saveLocationConsent(username, true);
  refreshConsent(username);
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  try {
    expect(saveLocationSharingConsent(username)).toBe(false);
    expect(saveLocationConsent(username, false)).toBe(true);
    expect(hasLocationConsent()).toBe(false);
  } finally {
    write.mockRestore();
  }
});

it("계정별 사용 중지는 약관 이력을 변경하지 않고 새 위치 제공을 차단한다", () => {
  saveLocationConsent(username, true);
  const history = localStorage.getItem(key);
  saveLocationPaused(username, true);
  refreshConsent(username);
  expect(hasLocationConsent()).toBe(true);
  expect(canUseLocation()).toBe(false);
  expect(saveLocationSharingConsent(username)).toBe(false);
  saveLocationConsent("bob", true);
  refreshConsent("bob");
  expect(canUseLocation()).toBe(true);
  refreshConsent(username);
  expect(canUseLocation()).toBe(false);
  saveLocationPaused(username, false);
  refreshConsent(username);
  expect(canUseLocation()).toBe(true);
  expect(localStorage.getItem(key)).toBe(history);
});
