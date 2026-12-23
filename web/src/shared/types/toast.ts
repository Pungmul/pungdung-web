import type { ToastItem } from "@pungdung/bridge-contract";

export type { ToastItem };
export type ToastType = ToastItem["type"];
export interface ToastConfig {
  message: string;
  type?: ToastType;
  duration?: number;
}
