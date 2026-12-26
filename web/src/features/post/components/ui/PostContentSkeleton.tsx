import { HandThumbUpIcon } from "@heroicons/react/24/outline";

import { SkeletonView } from "@/shared/components";
import { CommentOutline, EyeIcon } from "@/shared/components/Icons";

export function PostContentSkeleton() {
  return (
    <div className="flex-grow flex flex-col">
      <div
        className="flex flex-col px-[24px] py-[20px] bg-background gap-[36px]"
      >
        <div className="flex flex-col gap-[16px]">
          <SkeletonView className="w-[80%] h-[32px] rounded-sm" />
          <div className="flex flex-row justify-between items-start">
            <div className="flex flex-row gap-2 items-center">
              <SkeletonView
                style={{ height: 24, width: 48, borderRadius: 4 }}
              />
            </div>
            <div className="flex items-center text-[13px]" aria-hidden>
              <EyeIcon className="size-6 p-1 text-grey-500" />
              <PostCountSkeleton />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-[12px]">
          <SkeletonView
            style={{ height: 20, width: "100%", borderRadius: 4 }}
          />
          <SkeletonView
            style={{ height: 20, width: "100%", borderRadius: 4 }}
          />
          <SkeletonView style={{ height: 20, width: "40%", borderRadius: 4 }} />
        </div>
        <PostActionSkeleton />
      </div>
    </div>
  );
}

export function PostCountSkeleton() {
  return <SkeletonView className="h-5 w-[3ch] rounded-sm" />;
}

export function PostActionSkeleton() {
  return (
    <div className="flex items-center gap-2" aria-hidden>
      <div className="flex items-center text-[13px]">
        <HandThumbUpIcon className="size-7 p-1 text-[#FF7B7B]" />
        <PostCountSkeleton />
      </div>
      <div className="flex items-center">
        <CommentOutline className="size-7 p-1 text-grey-400" />
        <PostCountSkeleton />
      </div>
    </div>
  );
}
