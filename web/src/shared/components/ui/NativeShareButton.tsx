"use client";

import { useEffect, useState } from "react";

import { ShareIcon } from "@heroicons/react/24/outline";
import { DEVICE_ACTION_VERSION } from "@pungdung/bridge-contract";

import { getNativeAppInfo, runDeviceAction } from "@/shared/lib/native-app-info";
import { Toast } from "@/shared/store";

type Props = {
  kind: "link" | "image";
  url?: string | undefined;
  label: string;
  className?: string;
};

export function NativeShareButton({ kind, url, label, className }: Props) {
  const [supported, setSupported] = useState(false);
  const [presenting, setPresenting] = useState(false);
  useEffect(() => {
    if (!window.ReactNativeWebView) return;
    let disposed = false;
    void getNativeAppInfo().then(result => {
      if (disposed || result.status !== "available") return;
      const { capabilities, bridgeVersion } = result.info;
      const available = kind === "link" ? capabilities.shareLink : capabilities.shareFile;
      setSupported(bridgeVersion >= DEVICE_ACTION_VERSION && !!available);
    });
    return () => { disposed = true; };
  }, [kind]);

  if (!supported || (kind === "image" && (!url || /^(blob|data):/.test(url)))) return null;
  async function share() {
    setPresenting(true);
    try {
      const result = await runDeviceAction({ kind, url: url ?? window.location.pathname });
      if (result !== "done") Toast.show({ type: "error", message: "공유 화면을 열지 못했어요." });
    } finally {
      setPresenting(false);
    }
  }
  return (
    <button type="button" aria-label={label} className={className}
      disabled={presenting} onClick={() => void share()}>
      <ShareIcon className="size-5" />
    </button>
  );
}
