"use client";

import { useState } from "react";

import { ExclamationCircleIcon } from "@heroicons/react/24/outline";

import { useLocationAccess } from "./useLocationAccess";
import { locationStore } from "../store/locationStore";

type LocationAllowCtaProps = {
  onAllowed?: () => void | Promise<void>;
};

export function LocationAllowCta({ onAllowed }: LocationAllowCtaProps) {
  const locationSource = locationStore((state) => state.locationSource);
  const [tooltipPinned, setTooltipPinned] = useState(false);
  const [tooltipHovered, setTooltipHovered] = useState(false);
  const { access, enabled, busy, notice, allow } = useLocationAccess(onAllowed);
  const tooltipOpen = tooltipPinned || tooltipHovered;

  if (enabled && (access === "unknown" || access === "granted" || (access === "browser" && locationSource === "gps"))) {
    return null;
  }
  return (
    <>
      <div className="relative z-30 flex shrink-0 items-center gap-[6px] overflow-visible">
        <button
          type="button"
          disabled={busy}
          className="flex items-center justify-center rounded-[4px] border border-grey-500 bg-background px-[6px] py-[4px] text-[12px] text-grey-600 disabled:opacity-50"
          onClick={() => void allow()}
        >
          내 위치 사용
        </button>
        <span
          className="relative inline-flex shrink-0 items-center overflow-visible"
          onMouseEnter={() => setTooltipHovered(true)}
          onMouseLeave={() => setTooltipHovered(false)}
        >
          <button
            type="button"
            className="size-6 text-grey-500"
            aria-label="위치 정보 안내"
            aria-expanded={tooltipOpen}
            onClick={() => setTooltipPinned((open) => !open)}
          >
            <ExclamationCircleIcon className="size-6" />
          </button>
          {tooltipOpen ? (
            <span
              role="tooltip"
              className="absolute right-0 top-[calc(100%+4px)] z-30 w-56 bg-[#222222]/80 px-3 py-2 text-[12px] leading-5 text-white"
            >
              위치 정보를 이용하면 내 주변의 정보를 받아올 수 있어요
            </span>
          ) : null}
        </span>
      </div>
      {notice && (
        <span role="alert" className="basis-full text-right text-[12px] font-normal leading-5 text-grey-600">
          {notice}
        </span>
      )}
    </>
  );
}
