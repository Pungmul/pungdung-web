"use client";

import { CSSProperties } from "react";
import Link, { LinkProps } from "next/link";
import { useRouter } from "next/navigation";

import { openNativeUrl, replaceNativeUrl } from "@/shared/lib/native-app-info";
import { useView } from "@/shared/lib/view/view-store-provider";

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
  prefetch = false,
  replace = false,
  onMouseEnter,
  onTouchStart,
  onPointerDown,
  onFocus,
  ...props
}) => {
  const view = useView();
  const router = useRouter();
  const { draggable = false, ...linkRest } = props;

  const resolvedHref = resolveHrefForBridge(href);
  const prefetchOnIntent = () => {
    void router.prefetch(resolvedHref);
  };

  if (view === "webview") {
    const handleClick = () => {
      const navigate = replace ? replaceNativeUrl : openNativeUrl;
      void navigate(resolvedHref).then((result) => {
        if (result === "unavailable") {
          if (replace) router.replace(resolvedHref);
          else router.push(resolvedHref);
        }
      });
    };

    return (
      <div
        role="link"
        tabIndex={0}
        className={[className, "cursor-pointer"].filter(Boolean).join(" ")}
        onClick={handleClick}
        onPointerDown={onPointerDown}
        onFocus={onFocus}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleClick();
          }
        }}
        draggable={draggable}
        style={style}
      >
        {children}
      </div>
    );
  }

  return (
    <Link
      href={href}
      prefetch={prefetch}
      replace={replace}
      className={className}
      style={style}
      draggable={draggable}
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
