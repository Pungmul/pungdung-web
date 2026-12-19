"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

import { APP_ACTIVE_EVENT, CLOSE_MODAL_EVENT, MODAL_CLOSED, MODAL_OPEN } from "@pungdung/bridge-contract";

import { getNativePort } from "@/shared/lib/native-port";

type Overlay = { close: () => void; image: boolean };
const overlays: Overlay[] = [];

function publish() {
  const top = overlays.at(-1);
  getNativePort()?.postMessage(top ? MODAL_OPEN(top.image) : MODAL_CLOSED);
}

function closeTop() {
  overlays.at(-1)?.close();
}

export function useNativeModal(open: boolean, onClose: () => void, image = false) {
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open || !getNativePort()) return;
    const overlay = { close: () => close.current(), image };
    overlays.push(overlay);
    if (overlays.length === 1) {
      window.addEventListener(CLOSE_MODAL_EVENT, closeTop);
      window.addEventListener(APP_ACTIVE_EVENT, publish);
    }
    publish();
    return () => {
      overlays.splice(overlays.indexOf(overlay), 1);
      if (!overlays.length) {
        window.removeEventListener(CLOSE_MODAL_EVENT, closeTop);
        window.removeEventListener(APP_ACTIVE_EVENT, publish);
      }
      publish();
    };
  }, [open, image]);
}
