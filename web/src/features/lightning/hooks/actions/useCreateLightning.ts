"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useLightningLocationUpdate } from "./useLightningLocationUpdate";
import { createLightning } from "../../api/client";
import type { CreateLightningResponse } from "../../api/client/dto.schema";
import { lightningQueries } from "../../queries";
import { buildLightningRequest } from "../../services/build-lightning-request";
import type { LightningCreateFormData } from "../../types/schemas";

export const useCreateLightning = () => {
  const queryClient = useQueryClient();
  const updateLocation = useLightningLocationUpdate();

  return useMutation({
    mutationFn: async (
      formData: LightningCreateFormData
    ): Promise<CreateLightningResponse> => {
      const request = buildLightningRequest(formData);
      const expectedAccount = await updateLocation();
      if (!expectedAccount) throw new DOMException("위치 제공을 취소했어요.", "AbortError");
      return createLightning(request, expectedAccount);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.refetchQueries(lightningQueries.lightningData()),
        queryClient.refetchQueries(lightningQueries.participationStatus()),
      ]);
    },
  });
};
