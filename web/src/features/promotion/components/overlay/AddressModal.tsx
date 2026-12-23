"use client";

import { type MouseEvent, useImperativeHandle, useState } from "react";

import { Modal } from "@/shared";
import { openNativeUrl, runDeviceAction } from "@/shared/lib/native-app-info";
import { getNativePort } from "@/shared/lib/native-port";
import { Toast } from "@/shared/store";
import type { Address } from "@/shared/types";

import { getAddressMapTitle } from "../../lib";

/** 카카오 맵 줌 레벨  1 ~ 8 클 수록 축소*/
const KAKAO_MAP_ZOOM_LEVEL = 1;

/** 네이버 맵 줌 레벨  4 ~ 20 클 수록 확대*/
const NAVER_MAP_ZOOM_LEVEL = 18;

interface AddressModalProps {
  address?: Address;
  modalRef: React.RefObject<AddressModalHandle | null>;
}

export interface AddressModalHandle {
  handleClose: () => void;
  handleOpen: () => void;
}

export function AddressModal({ address, modalRef }: AddressModalProps) {
  const [isOpen, setIsOpen] = useState(false);

  const handleClose = () => {
    setIsOpen(false);
  };

  const handleOpen = () => {
    setIsOpen(true);
  };

  useImperativeHandle(modalRef, () => ({
    handleClose,
    handleOpen,
  }));

  const mapTitle = getAddressMapTitle(address);

  async function openMap(event: MouseEvent<HTMLAnchorElement>, provider: "naver" | "kakao") {
    event.stopPropagation();
    handleClose();
    if (!address || !getNativePort()) return;
    event.preventDefault();
    const { href } = event.currentTarget;
    const { latitude, longitude } = address;
    const result = await runDeviceAction({
      kind: "map", destination: { provider, title: mapTitle, latitude, longitude },
    });
    if (result === "done") return;
    if (result === "unavailable") {
      const opened = await openNativeUrl(href);
      if (opened === "done" || opened === "inactive") return;
    }
    Toast.show({ type: "error", message: "지도를 열지 못했어요." });
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} hasHeader={false}>
      <div className="flex flex-col gap-[12px] px-[12px] py-[8px]">
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={`https://map.naver.com/p?title=${encodeURIComponent(
            mapTitle
          )}&lng=${address?.longitude}&lat=${address?.latitude}&zoom=${NAVER_MAP_ZOOM_LEVEL}`}
          onClick={(e) => void openMap(e, "naver")}
          className="text-white text-[16px] text-center font-semibold bg-[#2db400] rounded-[8px] p-[8px]"
          aria-label="네이버 지도에서 위치 보기"
        >
          네이버 지도로 보기
        </a>
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={`https://map.kakao.com/link/map/${encodeURIComponent(mapTitle)},${address?.latitude},${address?.longitude},${KAKAO_MAP_ZOOM_LEVEL}`}
          onClick={(e) => void openMap(e, "kakao")}
          className="text-grey-800 text-[16px] text-center font-semibold bg-[#FEE500] rounded-[8px] p-[8px]"
          aria-label="카카오 지도에서 위치 보기"
        >
          카카오 지도로 보기
        </a>
      </div>
    </Modal>
  );
}
