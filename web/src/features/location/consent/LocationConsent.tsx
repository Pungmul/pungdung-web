"use client";

import { useEffect, useId, useLayoutEffect, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { Button } from "@/shared/components/buttons";
import { Checkbox } from "@/shared/components/form/Checkbox";
import { Toggle } from "@/shared/components/form/Toggle";
import Modal from "@/shared/components/ui/Modal";

import { locationTermsUrl, refreshConsent, requestLocationConsent, saveLocationConsent, saveLocationSharingConsent, useLocationConsent } from "./consent";
import { locationStore } from "../store/locationStore";

import { nearLightningQueryKey } from "@/features/home/constant/near-lightning-query-key";

function TermsLink() {
  return <a className="text-sm text-grey-600 underline underline-offset-4" href={locationTermsUrl} target="_blank" rel="noreferrer">위치기반서비스 이용약관 보기</a>;
}

export function LocationConsentHost({ username }: { username: string | undefined }) {
  const client = useQueryClient();
  const prompt = useLocationConsent((state) => state.prompt);
  const [error, setError] = useState(false);
  const [checked, setChecked] = useState(false);

  useLayoutEffect(() => {
    const refresh = () => refreshConsent(username);
    const unsubscribe = useLocationConsent.subscribe((next, prev) => {
      if (next.agreed === prev.agreed && next.username === prev.username) return;
      locationStore.getState().resetLocation();
      void client.resetQueries({ queryKey: nearLightningQueryKey });
    });
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener(APP_ACTIVE_EVENT, refresh);
    return () => {
      unsubscribe();
      window.removeEventListener("storage", refresh);
      window.removeEventListener(APP_ACTIVE_EVENT, refresh);
      refreshConsent();
      locationStore.getState().resetLocation();
    };
  }, [client, username]);

  useEffect(() => {
    setError(false);
    setChecked(false);
  }, [prompt]);

  if (!prompt) return null;

  function finish(accepted: boolean) {
    if (!prompt) return;
    if (accepted) {
      const saved = username && (prompt.sharing
        ? saveLocationSharingConsent(username)
        : saveLocationConsent(username, true));
      if (!saved) {
        setError(true);
        return;
      }
    }
    useLocationConsent.setState({ prompt: null });
    refreshConsent(username);
    prompt.resolve(accepted);
  }

  return (
    <Modal
      isOpen
      placement="bottom"
      title={prompt.sharing ? "번개 참가자와 위치를 공유할까요?" : "위치기반서비스 이용약관 동의"}
      onClose={() => finish(false)}
      className="text-grey-800"
    >
      {prompt.sharing ? (
        <div className="px-4">
          <p className="mb-4 text-sm leading-6 text-grey-600">
            이번에 현재 좌표를 풍덩 서버에 보내면 5분간 보관돼요. 그동안 내가 참여한 번개 중 성사된 모든 모임의 참가자가 서로의 위치를 확인하기 위해 내 아이디(이메일), 좌표와 기록 시각을 조회할 수 있어요. 생성이나 참여에 실패해도 전송한 위치는 최대 5분간 남아요.
          </p>
          <TermsLink />
        </div>
      ) : (
        <>
          <div className="mt-2 px-4">
            <iframe
              title="위치기반서비스 이용약관 전문"
              src={locationTermsUrl + "#sheet"}
              className="block h-[min(225px,38dvh)] w-full rounded-lg border-0 bg-[#f7f7f8]"
            />
          </div>
          <Checkbox
            label="위치기반서비스 이용약관에 동의합니다."
            value={checked}
            onChange={setChecked}
            className="focus-within:ring-2 focus-within:ring-inset focus-within:ring-primary"
          />
        </>
      )}
      {error && <p role="alert" className="px-4">동의를 저장하지 못했어요. 로그인과 브라우저 저장 설정을 확인해 주세요.</p>}
      <div className="mt-4 flex gap-2 px-4 font-semibold">
        <Button type="button" className="flex-1 border border-grey-400 bg-background text-grey-800" onClick={() => finish(false)}>취소</Button>
        <Button
          type="button"
          disabled={!prompt.sharing && !checked}
          className="h-auto min-h-12 flex-1 px-2"
          onClick={() => finish(true)}
        >
          {prompt.sharing ? "이번 위치 제공에 동의하고 계속하기" : "확인"}
        </Button>
      </div>
    </Modal>
  );
}

export function LocationConsentSetting() {
  const toggleId = useId();
  const { agreed, username } = useLocationConsent();
  const [error, setError] = useState(false);
  function toggle() {
    setError(false);
    if (!agreed) {
      void requestLocationConsent();
      return;
    }
    if (!username || !saveLocationConsent(username, false)) {
      setError(true);
      return;
    }
    refreshConsent(username);
  }

  return (
    <section className="space-y-2 px-2 py-4">
      <div className="flex items-center font-semibold text-grey-700">
        <label htmlFor={toggleId} className="flex-1 cursor-pointer py-2">위치기반서비스 이용 동의</label>
        <Toggle id={toggleId} label="위치기반서비스 이용 동의" checked={agreed} toggle={toggle} />
      </div>
      <p className="text-xs leading-5 text-grey-500">이 기기의 현재 계정에만 적용돼요. 철회해도 이미 전송한 위치는 전송 시점부터 최대 5분간 남아요.</p>
      <TermsLink />
      {error && <p role="alert">철회하지 못했어요. 브라우저 저장 설정을 확인해 주세요.</p>}
    </section>
  );
}
