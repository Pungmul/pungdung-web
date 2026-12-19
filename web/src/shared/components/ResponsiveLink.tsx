"use client";

import { type CSSProperties, useState } from "react";
import Link, { LinkProps } from "next/link";
import { useRouter } from "next/navigation";

import { useScreenRouter } from "@/shared/lib/useScreenRouter";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

interface CustomLinkProps extends LinkProps {
  className?: string;
  draggable?: boolean;
  children: React.ReactNode;
  style?: CSSProperties;
  onPointerDown?: React.PointerEventHandler<HTMLElement>;
  onFocus?: React.FocusEventHandler<HTMLElement>;
}

function resolveHrefForBridge(href: LinkProps["href"]): string {
  if (typeof href === "string") {
    return href;
  }
  const params = new URLSearchParams();
  if (typeof href.query === "object" && href.query) {
    for (const [key, value] of Object.entries(href.query)) {
      for (const part of Array.isArray(value) ? value : [value]) {
        if (part != null) params.append(key, String(part));
      }
    }
  }
  const search = href.search || (typeof href.query === "string" ? href.query : params.toString());
  const hash = href.hash || "";
  const path = href.href || href.pathname || "";
  return path + (search ? "?" + search.replace(/^\?/, "") : "") +
    (hash ? "#" + hash.replace(/^#/, "") : "");
}

export const WebViewLink: React.FC<CustomLinkProps> = ({
  href,
  className,
  children,
  style,
  prefetch,
  replace = false,
  onClick,
  onMouseEnter,
  onTouchStart,
  onPointerDown,
  onFocus,
  ...props
}) => {
  const screen = useScreenRouter();
  const [navigating, setNavigating] = useState(false);
  const router = useRouter();
  const { draggable = false, ...linkRest } = props;

  const resolvedHref = resolveHrefForBridge(href);
  const prefetchOnIntent = () => {
    if (prefetch === false || getRuntimeEnvironment() === "webview") return;
    void router.prefetch(resolvedHref);
  };

  return (
    <Link
      href={href}
      prefetch={getRuntimeEnvironment() === "webview" || prefetch === undefined ? false : prefetch}
      replace={replace}
      className={className}
      style={style}
      draggable={draggable}
      aria-busy={navigating || undefined}
      onClick={async (event) => {
        onClick?.(event);
        if (event.defaultPrevented || getRuntimeEnvironment() !== "webview" ||
            event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        if (navigating) return;
        const navigate = replace ? screen.replace : screen.push;
        setNavigating(true);
        try {
          await navigate(resolvedHref, props.scroll === undefined ? undefined : { scroll: props.scroll });
        } finally {
          setNavigating(false);
        }
      }}
      onMouseEnter={(e) => {
        prefetchOnIntent();
        onMouseEnter?.(e);
      }}
      onTouchStart={(e) => {
        prefetchOnIntent();
        onTouchStart?.(e);
      }}
      onPointerDown={onPointerDown}
      onFocus={onFocus}
      {...linkRest}
    >
      {children}
    </Link>
  );
};
