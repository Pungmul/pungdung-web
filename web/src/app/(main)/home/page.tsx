import { cookies } from "next/headers";

import dayjs from "dayjs";
import { Suspense } from "@suspensive/react";

import { hasAuthSessionCookie, LoginRequiredPage } from "@/features/auth";
import { FrequentBoards } from "@/features/board";
import {
  HomeHeader,
  HomeHotPostList,
  HomeNearLightningAllowCta,
} from "@/features/home";
import { NearbyLightningHeading, NearLightningContent } from "@/features/lightning";
import { LocationReferenceHint } from "@/features/location";
import { NotificationPermissionRequestCTA } from "@/features/notification";

import { SkeletonView } from "@/shared";

export default async function Home() {
  const cookieStore = await cookies();
  if (
    !hasAuthSessionCookie(
      cookieStore.get("accessToken")?.value,
      cookieStore.get("refreshToken")?.value
    )
  ) {
    return <LoginRequiredPage returnPath="/home" />;
  }

  const timeString = dayjs().format("YYYY.MM.DD HH:mm");

  return (
    <div className="relative w-full flex flex-col flex-grow max-w-[100dvw] min-w-[360px]">
      <div className="flex flex-col flex-grow md:max-w-[768px] md:w-full lg:w-[768px] md:mx-auto">
        <header className="flex flex-col gap-[12px] py-[24px]">
          <Suspense
            clientOnly
            fallback={
              <div className="flex flex-row justify-between items-end px-[24px]">
                <SkeletonView className="w-[240px] h-[28px] rounded-[8px] md:rounded-[4px]" />
              </div>
            }
          >
            <HomeHeader />
          </Suspense>
          <FrequentBoards />
        </header>
        <main className="relative w-full h-full flex-grow flex flex-col gap-[32px]">
          <section className="flex flex-col gap-[12px] pb-[16px]">
            <NearLightningContent
              header={
                <div className="relative flex flex-row flex-wrap items-center justify-between gap-2 overflow-visible px-[24px]">
                  <NearbyLightningHeading as="h2" className="min-w-0 text-h2" />
                  <HomeNearLightningAllowCta />
                </div>
              }
              footer={
                <div className="px-[24px]">
                  <LocationReferenceHint />
                </div>
              }
            />
          </section>
          <section className="flex flex-col gap-[28px] pb-[32px]">
            <div className="flex flex-row items-end px-[24px] gap-[8px]">
              <h2 className="flex flex-row items-end text-h2">
                지금 뜨는 인기글
              </h2>
              <span className="text-grey-400 text-m1">{timeString}기준</span>
            </div>
            <div className="px-[32px]">
              <HomeHotPostList />
            </div>
          </section>
        </main>
        <NotificationPermissionRequestCTA />
      </div>
    </div>
  );
}
