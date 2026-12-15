import { forwardRef, memo } from "react";

import { CHAT_ICON_PATH } from "@pungdung/design-tokens";

import { cn } from "@/shared/lib";

import { IconProps } from "../../types/type";

const ChatIconFilled = memo(
  forwardRef<SVGSVGElement, IconProps>(function ChatIconFilled(
    { title, titleId, className, ...props },
    ref
  ) {
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 32 32"
        fill="none"
        aria-labelledby={titleId}
        className={cn("size-full", className)}
        {...props}
      >
        {title ? <title id={titleId}>{title}</title> : null}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d={CHAT_ICON_PATH}
          fill="currentColor"
        />
      </svg>
    );
  })
);

export default ChatIconFilled;
