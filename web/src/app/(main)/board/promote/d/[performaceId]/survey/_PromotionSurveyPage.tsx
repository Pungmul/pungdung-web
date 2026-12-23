"use client";

import { useEffect, useRef } from "react";

import { useMutation, useQueryClient, useSuspenseQueries } from "@tanstack/react-query";

import dayjs from "dayjs";

import type { PromotionSurveySubmitAnswer } from "@/features/promotion";
import {
  promotionQueries,
  PromotionSummaryCard,
  PromotionSurveyForm,
  resolvePromotionApplyLabel,
  submitPromotionSurvey,
} from "@/features/promotion";

import { AlertDialog, Header, Space } from "@/shared";
import { useScreenRouter } from "@/shared/lib/useScreenRouter";

import { finishPromotionSurvey } from "../usePromotionSurveyNavigation";
import { PromotionHeaderTitle } from "../_PromotionHeaderTitle";

export function PromotionSurveyRoutePage({
  performaceId,
}: {
  performaceId: string;
}) {
  const router = useScreenRouter();
  const profileTitleRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const [{ data: promotionDetail }, { data: appliedList }] = useSuspenseQueries({
    queries: [
      promotionQueries.detail(performaceId),
      promotionQueries.upcomingList(),
    ],
  });
  const hasApplied = appliedList.some(
    (booking) => booking.publicKey === performaceId
  );
  const leaveToPromotionList = () => {
    router.replace("/board/promote/l");
  };

  const { mutate: submitAnswerMutation } = useMutation({
    mutationFn: (answerList: PromotionSurveySubmitAnswer[]) =>
      submitPromotionSurvey(performaceId, answerList),
  });

  useEffect(() => {
    document.title = `풍덩 | ${promotionDetail.title} 설문`;
  }, [promotionDetail.title]);

  const applyLabel = resolvePromotionApplyLabel({
    status: promotionDetail.status,
    closeAt: promotionDetail.closeAt,
    now: dayjs(),
  });

  if (hasApplied) {
    return (
      <AlertDialog
        isOpen
        title="알림"
        message="이미 신청한 공연입니다."
        onConfirm={leaveToPromotionList}
        onClose={leaveToPromotionList}
      />
    );
  }

  if (applyLabel.kind !== "dday" && applyLabel.kind !== "countdown") {
    return (
      <AlertDialog
        isOpen
        title="알림"
        message={
          applyLabel.kind === "closed"
            ? applyLabel.label
            : "신청할 수 없는 공연이에요"
        }
        onConfirm={leaveToPromotionList}
        onClose={leaveToPromotionList}
      />
    );
  }

  return (
    <div className="w-full flex flex-col gap-[12px] md:max-w-[768px] mx-auto min-h-screen bg-background">
      <Header
        title={
          <PromotionHeaderTitle
            title={promotionDetail.title}
            profileTitleRef={profileTitleRef}
          />
        }
        onLeftClick={() => {
          if (confirm("공연 신청을 중단할까요?")) {
            router.back();
          }
        }}
      />
      <main className="w-full min-h-0 flex flex-col bg-grey-100 flex-grow">
        <PromotionSummaryCard
          titleRef={profileTitleRef}
          posterImage={
            promotionDetail.performanceImageInfoList?.[0]?.imageUrl || ""
          }
          title={promotionDetail.title}
          address={promotionDetail.address ?? null}
          startAt={promotionDetail.startAt}
        />
        <Space h={24} />
        <PromotionSurveyForm
          questions={promotionDetail.questions || []}
          onSubmit={(answers) => {
            const latestApplyLabel = resolvePromotionApplyLabel({
              status: promotionDetail.status,
              closeAt: promotionDetail.closeAt,
              now: dayjs(),
            });
            if (
              latestApplyLabel.kind !== "dday" &&
              latestApplyLabel.kind !== "countdown"
            ) {
              alert(
                latestApplyLabel.kind === "closed"
                  ? latestApplyLabel.label
                  : "신청할 수 없는 공연이에요"
              );
              return;
            }
            const answerList: PromotionSurveySubmitAnswer[] =
              Object.entries(answers).map(([questionId, answer]) => ({
                questionId: Number(questionId),
                selectedOptionIds: answer.selectedOptionIds || [],
                answerText: answer.answerText || null,
              }));
            submitAnswerMutation(answerList, {
              onSuccess: async () => {
                await queryClient.invalidateQueries({
                  queryKey: promotionQueries.upcomingList().queryKey,
                });
                alert("설문이 성공적으로 제출되었습니다!");
                await finishPromotionSurvey(router, performaceId);
              },
              onError: () => {
                alert("설문 제출 중 오류가 발생했습니다.");
              },
            });
          }}
        />
      </main>
    </div>
  );
}
