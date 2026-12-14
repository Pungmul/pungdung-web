"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

import { LEAVE_GUARD_OFF, LEAVE_GUARD_ON } from "@pungdung/bridge-contract";
import { useNavigationGuard } from "next-navigation-guard";

import { getNativePort } from "@/shared/lib/native-port";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";
import { Alert } from "@/shared/store";

export type ConfirmPageLeaveAlert = {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
};

function setAppLeaveGuard(enabled: boolean) {
  if (getRuntimeEnvironment() !== "webview") return;
  const port = getNativePort();
  port?.postMessage(enabled ? LEAVE_GUARD_ON : LEAVE_GUARD_OFF);
}

// 화면 안 이동은 Alert
// 탭 닫기, 새로고침은 브라우저 beforeunload
export function useConfirmPageLeave({
  enabled,
  alert,
}: {
  enabled: boolean;
  alert: ConfirmPageLeaveAlert;
}) {
  const enabledRef = useRef(enabled);
  const allowLeaveRef = useRef(false);
  const alertRef = useRef(alert);

  useLayoutEffect(() => {
    enabledRef.current = enabled;
    alertRef.current = alert;
  }, [enabled, alert]);

  useEffect(() => {
    if (!enabled || allowLeaveRef.current) return;
    setAppLeaveGuard(true);
    return () => setAppLeaveGuard(false);
  }, [enabled]);

  const allowLeave = useCallback(() => {
    setAppLeaveGuard(false);
    allowLeaveRef.current = true;
  }, []);

  const isEnabled = useCallback(
    () => enabledRef.current && !allowLeaveRef.current,
    []
  );

  const confirm = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        const copy = alertRef.current;
        Alert.confirm({
          title: copy.title,
          message: copy.message,
          confirmText: copy.confirmText ?? "나가기",
          cancelText: copy.cancelText ?? "머무르기",
          onConfirm: () => resolve(true),
          onCancel: () => resolve(false),
        });
      }),
    []
  );

  useNavigationGuard({
    enabled: isEnabled,
    confirm,
  });

  return { allowLeave };
}
