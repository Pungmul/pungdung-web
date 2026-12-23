import { createRef } from "react";

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LightningBottomSheet } from "./LightningBottomSheet";
import type { LightningBottomSheetRefType } from "../../../types";

const motion = vi.hoisted(() => ({ finish: () => {}, animate: vi.fn() }));

vi.mock("framer-motion", async () => {
  const { useRef } = await import("react");
  return {
    motion: {
      div: ({ onAnimationComplete }: { onAnimationComplete: () => void }) => {
        motion.finish = onAnimationComplete;
        return <div />;
      },
    },
    useDragControls: () => ({}),
    useAnimate: () => [useRef(null), motion.animate],
  };
});

vi.mock("@/features/location", () => ({ LocationReferenceHint: () => null }));
vi.mock("../../section/nearby/LightningNearbyTitle", () => ({ LightningNearbyTitle: () => null }));

function renderSheet(pan: (() => void) | null) {
  const bottomSheetRef = createRef<LightningBottomSheetRefType>();
  const mapPanToCurrentRef = { current: pan };
  render(
    <LightningBottomSheet
      bottomSheetRef={bottomSheetRef}
      mapPanToCurrentRef={mapPanToCurrentRef}
      target="전체"
      targetOptions={["전체"]}
      setTarget={vi.fn()}
    >
      {null}
    </LightningBottomSheet>
  );
  return { bottomSheetRef, mapPanToCurrentRef };
}

describe("번개 바텀시트 진입과 지도 보정", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      disconnect() {}
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("지도가 먼저 준비되면 진입 완료 시 최신 위치로 한 번만 이동한다", () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { bottomSheetRef, mapPanToCurrentRef } = renderSheet(first);
    expect(bottomSheetRef.current?.isEntering()).toBe(true);
    mapPanToCurrentRef.current = latest;
    motion.finish();
    motion.finish();
    expect(bottomSheetRef.current?.isEntering()).toBe(false);
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledOnce();
  });

  it("시트가 먼저 열리면 이후 지도 이동을 막지 않는다", () => {
    const { bottomSheetRef } = renderSheet(null);
    motion.finish();
    expect(bottomSheetRef.current?.isEntering()).toBe(false);
  });

  it("진입 중 시트를 펼치면 늦은 완료 이벤트로 다시 이동하지 않는다", () => {
    const pan = vi.fn();
    const { bottomSheetRef } = renderSheet(pan);
    act(() => bottomSheetRef.current?.expand());
    expect(pan).toHaveBeenCalledOnce();
    motion.finish();
    expect(pan).toHaveBeenCalledOnce();
  });
});
