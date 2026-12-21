import { type RefObject, useLayoutEffect, useRef, useState } from "react";

export function PromotionHeaderTitle({
  title,
  profileTitleRef,
  showMenu = false,
}: {
  title: string;
  profileTitleRef: RefObject<HTMLDivElement | null>;
  showMenu?: boolean;
}) {
  const headerRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;

    const updateVisibility = () => {
      const profileTitle = profileTitleRef.current;
      setIsVisible(
        !!profileTitle &&
          profileTitle.getBoundingClientRect().bottom <= header.getBoundingClientRect().bottom
      );
    };

    updateVisibility();
    window.addEventListener("scroll", updateVisibility, true);
    window.addEventListener("resize", updateVisibility);
    return () => {
      window.removeEventListener("scroll", updateVisibility, true);
      window.removeEventListener("resize", updateVisibility);
    };
  }, [profileTitleRef]);

  return (
    <div ref={headerRef} className="flex h-full w-full items-center">
      <span
        aria-hidden={!isVisible}
        title={isVisible ? title : undefined}
        style={{ opacity: isVisible ? 1 : 0 }}
        className={`w-full truncate text-center text-sm lg:text-base font-normal text-grey-800 transition-opacity duration-200 ease-out motion-reduce:transition-none ${
          showMenu ? "px-24" : "px-16"
        } ${isVisible ? "" : "pointer-events-none select-none"}`}>
        {title}
      </span>
    </div>
  );
}
