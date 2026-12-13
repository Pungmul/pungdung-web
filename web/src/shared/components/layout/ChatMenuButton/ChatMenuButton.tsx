"use client";

import { usePathname } from "next/navigation";

import { Suspense } from "@suspensive/react";

import { ChatTabBadge } from "@/features/chat";

import { ChatIconFilled } from "@/shared/components/Icons";
import { WebViewLink } from "@/shared/components/ResponsiveLink";

type ChatMenuButtonProps = {
  linkClassName: string;
  iconWrapClassName: string;
  labelClassName: (isActive: boolean) => string;
  iconClassName: (isActive: boolean) => string;
  isAuthenticated: boolean;
};

function ChatMenuIcon({
  isActive,
  iconWrapClassName,
  iconClassName,
}: {
  isActive: boolean;
  iconWrapClassName: string;
  iconClassName: (isActive: boolean) => string;
}) {
  return (
    <ChatTabBadge>
      <span className={iconWrapClassName}>
        <ChatIconFilled className={iconClassName(isActive)} />
      </span>
    </ChatTabBadge>
  );
}

function ChatMenuIconFallback({
  isActive,
  iconWrapClassName,
  iconClassName,
}: {
  isActive: boolean;
  iconWrapClassName: string;
  iconClassName: (isActive: boolean) => string;
}) {
  return (
    <span className={iconWrapClassName}>
      <ChatIconFilled className={iconClassName(isActive)} />
    </span>
  );
}

export function ChatMenuButton({
  linkClassName,
  iconWrapClassName,
  labelClassName,
  iconClassName,
  isAuthenticated,
}: ChatMenuButtonProps) {
  const pathname = usePathname();
  const isActive = pathname.startsWith("/chats");

  return (
    <WebViewLink href="/chats/r/inbox" className={linkClassName} prefetch>
      {isAuthenticated ? (
        <Suspense
          clientOnly
          fallback={
            <ChatMenuIconFallback
              isActive={isActive}
              iconWrapClassName={iconWrapClassName}
              iconClassName={iconClassName}
            />
          }
        >
          <ChatMenuIcon
            isActive={isActive}
            iconWrapClassName={iconWrapClassName}
            iconClassName={iconClassName}
          />
        </Suspense>
      ) : (
        <ChatMenuIconFallback
          isActive={isActive}
          iconWrapClassName={iconWrapClassName}
          iconClassName={iconClassName}
        />
      )}
      <span className={labelClassName(isActive)}>채팅</span>
    </WebViewLink>
  );
}
