import { create } from "zustand";

import { MAX_TOAST_COUNT } from "@pungdung/bridge-contract";

import { sendNativeToast } from "../lib/native-app-info";
import { getRuntimeEnvironment } from "../lib/view/isWebViewUserAgent";
import type { ToastConfig, ToastItem } from "../types/toast";

const DEFAULT_TOAST_DURATION = 5000;

const pendingFallbacks = new Set<string>();
const timerMap = new Map<string, ReturnType<typeof setTimeout>>();

let toastIdSeed = 0;

const createToastId = () => {
  toastIdSeed += 1;
  return `${Date.now()}-${toastIdSeed}`;
};

const clearToastTimer = (id: string) => {
  const timer = timerMap.get(id);
  if (!timer) return;

  clearTimeout(timer);
  timerMap.delete(id);
};

const removeToast = (id: string) => {
  clearToastTimer(id);
  toastStore.setState((state) => ({
    toasts: state.toasts.filter((toast) => toast.id !== id),
  }));
};

interface ToastState {
  toasts: ToastItem[];
  hide: (id?: string) => void;
}

export const toastStore = create<ToastState>(() => ({
  toasts: [],
  hide: (id) => {
    if (id) {
      removeToast(id);
      return;
    }

    timerMap.forEach((timer) => clearTimeout(timer));
    timerMap.clear();
    toastStore.setState({ toasts: [] });
  },
}));

function showWebToast(toast: ToastItem) {
  toastStore.setState((state) => {
    const nextToasts = [...state.toasts, toast].slice(-MAX_TOAST_COUNT);
    const visibleToastIds = new Set(nextToasts.map(({ id }) => id));

    state.toasts.forEach(({ id }) => {
      if (!visibleToastIds.has(id)) {
        clearToastTimer(id);
      }
    });

    return { toasts: nextToasts };
  });

  if (toast.duration > 0) {
    const timer = setTimeout(() => {
      removeToast(toast.id);
    }, toast.duration);
    timerMap.set(toast.id, timer);
  }
}

export const Toast = {
  show: ({
    message,
    type = "success",
    duration = DEFAULT_TOAST_DURATION,
  }: ToastConfig) => {
    const toast: ToastItem = {
      id: createToastId(),
      message,
      type,
      duration,
    };

    if (getRuntimeEnvironment() !== "webview") return showWebToast(toast);
    pendingFallbacks.add(toast.id);
    void sendNativeToast({ action: "show", toast }).catch(() => false).then((handled) => {
      if (pendingFallbacks.delete(toast.id) && !handled) showWebToast(toast);
    });
  },
  hide: (id?: string) => {
    if (id) pendingFallbacks.delete(id);
    else pendingFallbacks.clear();
    toastStore.getState().hide(id);
    if (getRuntimeEnvironment() === "webview") {
      void sendNativeToast({ action: "hide", ...(id ? { id } : {}) }).catch(() => {});
    }
  },
};
