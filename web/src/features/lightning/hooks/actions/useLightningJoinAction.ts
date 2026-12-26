"use client";

import { useCallback } from "react";

import { useQueryClient } from "@tanstack/react-query";

import { ACCOUNT_MISMATCH } from "@/core/api/account-context";
import { ClientApiError } from "@/core/api/client";

import { Alert, Toast } from "@/shared";

import { useLightningLocationUpdate } from "./useLightningLocationUpdate";
import { joinLightningMeeting } from "../../api/client";
import { lightningQueries } from "../../queries";

/**
 * 카드 목록: 확인 후 참여·쿼리 갱신·토스트.
 */
export function useLightningJoinAction() {
  const queryClient = useQueryClient();
  const updateLocation = useLightningLocationUpdate();

  const handleJoinLightningMeeting = useCallback(
    ({ meetingId }: { meetingId: number }) => {
      Alert.confirm({
        title: "번개 참여",
        message:
          "번개에 참여하시겠습니까? 번개 참여 후 참여 취소는 불가능합니다.",
        onConfirm: () => {
          void (async () => {
            try {
              const expectedAccount = await updateLocation();
              if (!expectedAccount) return;
              await joinLightningMeeting({ meetingId }, expectedAccount);
              await queryClient.invalidateQueries(lightningQueries.all());
              Toast.show({
                message: "번개 참여에 성공했습니다.",
                type: "success",
              });
            } catch (error) {
              Toast.show({
                message: error instanceof ClientApiError && error.code === ACCOUNT_MISMATCH
                  ? error.message
                  : "번개 참여에 실패했습니다.",
                type: "error",
              });
            }
          })();
        },
      });
    },
    [queryClient, updateLocation]
  );

  return { handleJoinLightningMeeting };
}
