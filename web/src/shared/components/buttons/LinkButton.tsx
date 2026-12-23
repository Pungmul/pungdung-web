import React from "react";

import { WebViewLink } from "@/shared/components/ResponsiveLink";
import { cn } from "@/shared/lib";

import { LinkButtonProps } from "./type";

function LinkButton({ children, className, ...props }: LinkButtonProps) {
  return (
    <WebViewLink
      className={cn(
        "w-full h-[48px] text-[16px] rounded-[4px] cursor-pointer flex justify-center items-center flex-row",
        "bg-red-500 disabled:bg-red-200 text-background disabled:cursor-default",
        className
      )}
      {...props}
    >
      {children}
    </WebViewLink>
  );
}

export default React.memo(LinkButton);
