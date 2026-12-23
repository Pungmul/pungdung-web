"use client";

import { useEffect, useState } from "react";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import {
  getChatRoomLocalOverridesCache,
  subscribeChatRoomLocalOverridesCacheUpdated,
} from "../../../lib";
import type { ChatRoomLocalOverride } from "../../../types";

/**
 * IndexedDB의 로컬 오버라이드(채팅방 이름·프로필 이미지 덮어쓰기)를 hydrate하고
 * CustomEvent 구독을 통해 변경을 실시간으로 반영합니다.
 */
export function useChatRoomLocalOverrides(): Record<
  string,
  ChatRoomLocalOverride
> {
  const [localOverrides, setLocalOverrides] = useState<
    Record<string, ChatRoomLocalOverride>
  >({});

  useEffect(() => {
    let revision = 0;
    function refresh() {
      const current = ++revision;
      void getChatRoomLocalOverridesCache().then((record) => {
        if (current === revision) setLocalOverrides(record?.overrides ?? {});
      }).catch(() => {
        // 일시적인 읽기 실패 시 마지막으로 표시한 설정을 유지한다.
      });
    }

    refresh();
    window.addEventListener(APP_ACTIVE_EVENT, refresh);
    const unsubscribe = subscribeChatRoomLocalOverridesCacheUpdated((record) => {
      revision++;
      setLocalOverrides(record.overrides);
    });
    return () => {
      revision++;
      window.removeEventListener(APP_ACTIVE_EVENT, refresh);
      unsubscribe();
    };
  }, []);

  return localOverrides;
}
