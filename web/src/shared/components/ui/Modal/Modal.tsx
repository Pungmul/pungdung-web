"use client";
import React, { forwardRef, useEffect, useId, useSyncExternalStore } from "react";
import ReactDOM from "react-dom";

import { XMarkIcon } from "@heroicons/react/24/outline";

import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock";
import { useNativeModal } from "@/shared/hooks/useNativeModal";

import { cn } from "../../../lib";

interface ModalProps {
  placement?: "center" | "bottom";
  isOpen: boolean;
  children: React.ReactNode;
  onClose: () => void;
  title?: string;
  hasHeader?: boolean;
  style?: React.CSSProperties;
  className?: string;
  headerClassName?: string;
  overflow?: "visible" | "hidden" | "auto";
}

const subscribe = () => () => {};

function openDialog(dialog: HTMLDialogElement | null) {
  if (!dialog) return;
  dialog.showModal();
  return () => dialog.close();
}

const Modal = forwardRef<HTMLDivElement, ModalProps>(
  (
    {
      placement = "center",
      isOpen,
      children,
      onClose,
      title,
      hasHeader = true,
      style,
      className,
      headerClassName,
      overflow = "auto",
    },
    ref
  ) => {
    const isClient = useSyncExternalStore(subscribe, () => true, () => false);
    useBodyScrollLock(isOpen);
    useNativeModal(isOpen, onClose);
    const isBottom = placement === "bottom";
    const titleId = useId();
    const hasTitle = Boolean(title?.trim());
    const labelledBy = hasHeader && hasTitle ? titleId : undefined;
    const dialogLabel = labelledBy ? undefined : (hasTitle ? title : "대화 상자");

    useEffect(() => {
      if (!isOpen || isBottom) return;

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          onClose();
        }
      };

      document.addEventListener("keydown", handleKeyDown);

      return () => {
        document.removeEventListener("keydown", handleKeyDown);
      };
    }, [isOpen, isBottom, onClose]);

    if (!isClient || !isOpen) return null;

    const dialogProps = {
      "aria-modal": true,
      "aria-labelledby": labelledBy,
      "aria-label": dialogLabel,
    };
    const panel = (
      <div
        ref={ref}
        {...(!isBottom && { role: "dialog", ...dialogProps })}
        className={cn(
          "relative flex flex-col bg-background rounded-md shadow-lg",
          isBottom
            ? "max-h-[95dvh] w-full rounded-t-[20px] rounded-b-none pt-4 pb-[calc(20px+env(safe-area-inset-bottom))]"
            : "min-w-80 p-4",
          className
        )}
        style={{ ...style }}
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        {hasHeader && (
          <div
            className={cn(
              "relative flex flex-row justify-center items-center px-4 border-b border-b-grey-100 flex-shrink-0",
              isBottom && "justify-start border-0 pr-14",
              headerClassName
            )}
            style={{
              height: "56px",
            }}
          >
            {title ? (
              <div id={titleId} className={isBottom ? "text-[17px] font-bold" : "font-medium text-xl"}>
                {title}
              </div>
            ) : (
              <div className="h-8 w-4"></div>
            )}
            <button
              type="button"
              aria-label="닫기"
              className={cn(
                "right-4 self-center text-center absolute font-semibold text-4xl align-top",
                isBottom && "right-1.5 grid size-11 place-items-center"
              )}
              style={{ lineHeight: "3.5rem" }}
              onClick={onClose}
            >
              <span
                className="flex size-6 items-center justify-center"
                aria-hidden
              >
                <XMarkIcon className="size-full" />
              </span>
            </button>
          </div>
        )}
        <div
          className={cn("relative flex-grow overflow-x-visible", {
            "overflow-y-auto": overflow === "auto",
            "overflow-y-hidden": overflow === "hidden",
            "overflow-y-visible": overflow === "visible",
          })}
        >
          {children}
        </div>
      </div>
    );

    if (isBottom) {
      return ReactDOM.createPortal(
        <dialog
          ref={openDialog}
          {...dialogProps}
          className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-black/60"
          onCancel={onClose}
          onClick={onClose}
        >
          {panel}
        </dialog>,
        document.body
      );
    }

    return ReactDOM.createPortal(
      <div
        className="fixed top-0 left-0 z-modal flex h-full w-full items-center justify-center"
      >
        <div
          className="absolute top-0 left-0 w-full h-full"
          style={{
            backgroundColor: "rgba(0,0,0,0.4)",
          }}
          onClick={onClose}
        />
        {panel}
      </div>,
      document.body
    );
  }
);

Modal.displayName = "Modal";
export default Modal;
