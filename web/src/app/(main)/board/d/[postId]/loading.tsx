import { PostContentSkeleton } from "@/features/post";

import { Header } from "@/shared";

export default function Loading() {
  return (
    <div className="relative h-full w-full flex-grow bg-grey-100">
      <div className="mx-auto h-full w-full max-w-[768px]">
        <Header title="" isBackBtn={false} />
        <div className="h-4" />
        <PostContentSkeleton />
      </div>
    </div>
  );
}
