"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { myPageQueries } from "@/features/my-page";

import { useScreenRouter } from "@/shared/lib/useScreenRouter";

import { NotificationIcon } from "@/features/notification/components";

export function HomeHeader() {
  const router = useScreenRouter();
  const { data: myInfo } = useSuspenseQuery(myPageQueries.info());

  return (
    <div className="flex flex-row justify-between items-end px-[24px]">
      <h1 className="text-[18px] font-normal">
        {myInfo?.clubName || myInfo?.name}님 안녕하세요?
      </h1>
      <div className="flex flex-row justify-end">
        <button
          type="button"
          className="md:hidden"
          aria-label="알림"
          onClick={() => router.push("/notification")}
        >
          <span aria-hidden>
            <NotificationIcon />
          </span>
        </button>
      </div>
    </div>
  );
}
