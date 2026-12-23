import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useLightningCardMapSync } from "./useLightningCardMapSync";
import type { LightningBottomSheetRefType, LightningMeeting } from "../../types";

const location = { latitude: 37.5, longitude: 127 };
const lightningList = [{ id: 1, ...location } as LightningMeeting];

function renderCardSync(sheet: LightningBottomSheetRefType | null) {
  const panToCenter = vi.fn();
  const { result } = renderHook(() => useLightningCardMapSync({
    bottomSheetRef: { current: sheet },
    swiperRef: { current: null },
    lightningList,
    enabled: true,
    panToCenter,
  }));
  return { result, panToCenter };
}

it("모바일은 첫 카드가 현재 위치를 덮어쓰지 않고 선택할 때만 이동한다", () => {
  const { result, panToCenter } = renderCardSync({
    expand: vi.fn(),
    isEntering: () => false,
    getLevel: () => 308,
    reconcileLevelFromPosition: vi.fn(),
    onLevelChange: vi.fn(),
  });
  expect(panToCenter).not.toHaveBeenCalled();
  result.current.moveToLightningIndex(0);
  expect(panToCenter).toHaveBeenCalledExactlyOnceWith(location);
});

it("데스크톱은 기존대로 첫 카드 위치를 표시한다", () => {
  const { panToCenter } = renderCardSync(null);
  expect(panToCenter).toHaveBeenCalledExactlyOnceWith(location);
});
