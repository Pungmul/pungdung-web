"use client";
import { useImperativeHandle, useLayoutEffect, useRef, useState } from "react";

import {
  motion,
  PanInfo,
  useAnimate,
  useDragControls,
} from "framer-motion";
import type { ReactNode, RefObject } from "react";

import { LocationReferenceHint } from "@/features/location";

import { GPSOutline } from "@/shared/components/Icons";

import {
  GESTURE_THRESHOLD,
  GESTURE_VELOCITY_THRESHOLD,
  HIGH_LEVEL_VISIBLE_HEIGHT,
  LOW_LEVEL_VISIBLE_HEIGHT,
  MEDIUM_LEVEL_VISIBLE_HEIGHT,
} from "../../../constants";
import { getElementTranslateY } from "../../../lib/get-element-translate-y";
import { moveToMyLocation } from "../../../lib/move-to-my-location";
import { resolveNearestBottomSheetLevel } from "../../../lib/resolve-nearest-bottom-sheet-level";
import type { LightningBottomSheetRefType } from "../../../types";
import { LightningNearbyTitle } from "../../section/nearby/LightningNearbyTitle";

type LightningBottomSheetProps = {
  bottomSheetRef: RefObject<LightningBottomSheetRefType | null>;
  target: "전체" | "우리학교";
  targetOptions: readonly ("전체" | "우리학교")[];
  mapPanToCurrentRef: RefObject<(() => void) | null>;
  setTarget: (target: "전체" | "우리학교") => void;
  children: ReactNode;
};

type BottomSheetLevels = {
  low: number;
  medium: number;
  high: number;
};

const sheetLevels: BottomSheetLevels = {
  low: LOW_LEVEL_VISIBLE_HEIGHT,
  medium: MEDIUM_LEVEL_VISIBLE_HEIGHT,
  high: HIGH_LEVEL_VISIBLE_HEIGHT,
};

export function setUpLevel(level: number, levels = sheetLevels) {
  if (level === levels.low) {
    return levels.medium;
  }

  if (level === levels.medium) {
    return levels.high;
  }

  return levels.high;
}

const setDownLevel = (level: number, levels: BottomSheetLevels) => {
  if (level === levels.high) {
    return levels.medium;
  }

  if (level === levels.medium) {
    return levels.low;
  }

  return levels.low;
};

export function LightningBottomSheet({
  bottomSheetRef,
  target,
  setTarget,
  targetOptions,
  mapPanToCurrentRef,
  children,
}: LightningBottomSheetProps) {
  const levelChangeListener = useRef<
    ((oldLevel: number, newLevel: number) => void)[]
  >([]);
  const [container, containerAnimate] = useAnimate<HTMLDivElement>();
  const sheetRef = useRef<HTMLDivElement>(null);
  const [sheetHeight, setSheetHeight] = useState(HIGH_LEVEL_VISIBLE_HEIGHT);
  const levelRef = useRef(sheetLevels.medium);
  const entering = useRef(true);
  const dragControls = useDragControls();

  const completeEntry = () => {
    if (!entering.current) return;
    entering.current = false;
    mapPanToCurrentRef.current?.();
  };

  const getTranslateY = (visibleHeight: number) =>
    -Math.min(sheetHeight, visibleHeight);

  const snapToLevel = (
    newLevel: number,
    options: { notifyMap?: boolean; duration?: number } = {}
  ) => {
    const { notifyMap = false, duration = 0.3 } = options;
    const oldLevel = levelRef.current;

    containerAnimate(
      container.current,
      { y: getTranslateY(newLevel) },
      { duration, ease: "easeOut" }
    );
    levelRef.current = newLevel;

    if (entering.current) {
      completeEntry();
    } else if (notifyMap && oldLevel !== newLevel) {
      levelChangeListener.current.forEach((callback) =>
        callback(Math.min(oldLevel, sheetHeight), Math.min(newLevel, sheetHeight))
      );
    }
  };

  const moveToLevel = (newLevel: number) => {
    snapToLevel(newLevel, { notifyMap: true });
  };

  const reconcileLevelFromPosition = () => {
    // 진입 중인 시트의 중간 위치를 카드가 새 단계로 확정하지 않도록 한다.
    if (entering.current) return levelRef.current;
    const visibleHeight = Math.max(-getElementTranslateY(container.current), 0);
    const resolvedLevel = resolveNearestBottomSheetLevel(
      visibleHeight,
      sheetLevels
    );

    if (resolvedLevel !== levelRef.current) {
      snapToLevel(resolvedLevel, { notifyMap: false, duration: 0 });
    }

    return levelRef.current;
  };

  const expandSheet = () => {
    moveToLevel(sheetLevels.high);
  };

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;

    let previousHeight = HIGH_LEVEL_VISIBLE_HEIGHT;
    const updateSheetHeight = () => {
      const nextSheetHeight = sheet.offsetHeight;
      setSheetHeight(nextSheetHeight);
      const previous = Math.min(previousHeight, levelRef.current);
      const next = Math.min(nextSheetHeight, levelRef.current);
      previousHeight = nextSheetHeight;
      if (previous === next || entering.current) return;
      levelChangeListener.current.forEach((callback) => callback(previous, next));
      containerAnimate(container.current, { y: -next }, { duration: 0 });
    };

    updateSheetHeight();

    const resizeObserver = new ResizeObserver(updateSheetHeight);
    resizeObserver.observe(sheet);
    window.addEventListener("resize", updateSheetHeight);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateSheetHeight);
    };
  }, [container, containerAnimate]);

  useImperativeHandle(bottomSheetRef, () => ({
    expand: expandSheet,
    getLevel: () => Math.min(levelRef.current, sheetHeight),
    reconcileLevelFromPosition,
    isEntering: () => entering.current,
    onLevelChange: (callback: (oldLevel: number, newLevel: number) => void) => {
      levelChangeListener.current.push(callback);
      return () => {
        levelChangeListener.current = levelChangeListener.current.filter((listener) => listener !== callback);
      };
    },
  }));

  const handleDragEnd = (
    _: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (
      Math.abs(info.offset.y) > GESTURE_THRESHOLD ||
      Math.abs(info.velocity.y) > GESTURE_VELOCITY_THRESHOLD
    ) {
      const levels = sheetLevels;

      if (Math.abs(info.offset.y) > 300 || Math.abs(info.velocity.y) > 500) {
        const newLevel = info.offset.y > 0 ? levels.low : levels.high;
        moveToLevel(newLevel);
      } else {
        const newLevel =
          info.offset.y > 0
            ? setDownLevel(levelRef.current, levels)
            : setUpLevel(levelRef.current, levels);
        moveToLevel(newLevel);
      }
    } else {
      snapToLevel(levelRef.current);
    }
  };

  return (
    <motion.div
      drag="y"
      dragListener={false}
      dragControls={dragControls}
      dragDirectionLock
      dragElastic={0}
      dragConstraints={{
        top: getTranslateY(sheetLevels.high),
        bottom: getTranslateY(sheetLevels.low),
      }}
      initial={{ y: getTranslateY(sheetLevels.low) }}
      animate={{ y: getTranslateY(sheetLevels.medium) }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      onAnimationComplete={completeEntry}
      onDragEnd={handleDragEnd}
      className="absolute inset-x-0 top-full z-10 w-dvw"
      ref={container}
    >
      <div className="absolute bottom-full left-0 flex w-full flex-row items-center justify-end px-[16px] py-[8px]">
        <button
          type="button"
          aria-label="내 위치로 이동"
          className="flex size-12 flex-col items-center justify-center rounded-full bg-background shadow-lg"
          onClick={() => {
            if (mapPanToCurrentRef.current) void moveToMyLocation(mapPanToCurrentRef.current);
          }}
        >
          <span className="flex size-8 items-center justify-center" aria-hidden>
            <GPSOutline className="size-full text-grey-700 stroke-[2px]" />
          </span>
        </button>
      </div>
      <div
        ref={sheetRef}
        className="relative z-10 bottom-0 w-full rounded-tl-[12px] rounded-tr-[12px] shadow-up-md bg-background overflow-visible flex flex-col lg:h-full lg:w-[640px] lg:py-[32px] lg:gap-[24px]"
      >
        <div
          className="flex flex-col w-full cursor-grab active:cursor-grabbing touch-none"
          onPointerDown={(e) => dragControls.start(e)}
        >
          <div className="lg:hidden w-full py-[12px]">
            <div className="w-[136px] h-[4px] bg-grey-400 rounded-full mx-auto" />
          </div>
          <LightningNearbyTitle />
          <div className="flex flex-row gap-2 px-[24px] py-[8px]">
            {targetOptions.map((item) => (
              <button
                key={"target-option-" + item}
                type="button"
                aria-pressed={target === item}
                className={
                  "text-sm border border-grey-700 rounded-lg px-2 py-2 " +
                  (target === item
                    ? "text-background bg-grey-700"
                    : "text-grey-700")
                }
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => setTarget(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto py-[8px]">
          {children}
        </div>
        <div className="px-[24px] pb-[12px]">
          <LocationReferenceHint />
        </div>
      </div>
    </motion.div>
  );
}
