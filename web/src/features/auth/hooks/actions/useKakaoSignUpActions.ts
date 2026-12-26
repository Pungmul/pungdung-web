"use client";

import { useMutation, useSuspenseQuery } from "@tanstack/react-query";

import { clubQueries } from "@/features/club";

import { requestKakaoSignUp } from "../../api/client";
import { transformKakaoSignUpData } from "../../services";
import type { IKakaoSignUpFormData } from "../../types/schemas";

import { saveLocationConsent } from "@/features/location/consent/consent";
import { getMyPageInfo } from "@/features/my-page/api/client";

export function useKakaoSignUpActions() {
  const { data: clubList } = useSuspenseQuery(clubQueries.list());

  return useMutation<void, Error, IKakaoSignUpFormData & { locationAgree?: boolean | undefined }>({
    mutationFn: async (formData) => {
      await requestKakaoSignUp(transformKakaoSignUpData(clubList, formData));
      const member = await getMyPageInfo().catch(() => null);
      if (member) saveLocationConsent(member.username, !!formData.locationAgree);
    },
  });
}
