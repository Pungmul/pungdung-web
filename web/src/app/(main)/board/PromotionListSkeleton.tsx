import { PromotionPostBoxSkeleton } from "@/features/promotion";

export function PromotionListSkeleton() {
  return (
    <ul className="relative grid grid-cols-2 md:grid-cols-3 gap-[12px] w-full bg-background px-[24px] md:px-0 list-none">
      <PromotionPostBoxSkeleton length={9} />
    </ul>
  );
}
