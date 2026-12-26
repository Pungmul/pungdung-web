"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { locationTermsUrl, refreshConsent, requestLocationConsent, saveLocationConsent, useLocationConsent } from "./consent";
import { locationStore } from "../store/locationStore";

import { nearLightningQueryKey } from "@/features/home/constant/near-lightning-query-key";

function TermsLink() {
  return <a className="text-sm text-grey-600 underline underline-offset-4" href={locationTermsUrl} target="_blank" rel="noreferrer">위치기반서비스 이용약관 보기</a>;
}

export function LocationConsentHost({ username }: { username: string | undefined }) {
  const client = useQueryClient();
  const prompt = useLocationConsent((state) => state.prompt);
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState(false);
  const [checked, setChecked] = useState(false);
  const [missing, setMissing] = useState(false);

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
    setMissing(false);
    if (prompt && !dialog.current?.open) dialog.current?.showModal();
  }, [prompt]);

  if (!prompt) return null;

  function finish(accepted: boolean) {
    if (!prompt) return;
    if (accepted && !prompt.sharing && !checked) {
      setMissing(true);
      return;
    }
    if (accepted && (!username || (!prompt.sharing && !saveLocationConsent(username, true)))) {
      setError(true);
      return;
    }
    useLocationConsent.setState({ prompt: null });
    refreshConsent(username);
    prompt.resolve(accepted);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="location-title"
      onCancel={() => finish(false)}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[95dvh] w-full max-w-none rounded-t-[20px] bg-background px-5 pb-[calc(20px+env(safe-area-inset-bottom))] text-grey-800 backdrop:bg-black/60"
    >
      <header className="flex h-[86px] items-center justify-between">
        <h2 id="location-title" className="text-[17px] font-bold">
          {prompt.sharing ? "번개 참가자와 위치를 공유할까요?" : "위치기반서비스 이용약관 동의"}
        </h2>
        <button type="button" aria-label="닫기" className="-mr-2.5 grid size-11 place-items-center" onClick={() => finish(false)}>
          <XMarkIcon className="size-6" />
        </button>
      </header>
      {prompt.sharing ? (
        <>
          <p className="mb-4 text-sm leading-6 text-grey-600">
            이번에 현재 좌표를 풍덩 서버에 보내면 5분간 보관돼요. 그동안 내가 참여한 번개 중 성사된 모든 모임의 참가자가 서로의 위치를 확인하기 위해 내 아이디(이메일), 좌표와 기록 시각을 조회할 수 있어요. 생성이나 참여에 실패해도 전송한 위치는 최대 5분간 남아요.
          </p>
          <TermsLink />
        </>
      ) : (
        <>
          <iframe
            title="위치기반서비스 이용약관 전문"
            src={locationTermsUrl + "#sheet"}
            className="mt-2 block h-[min(225px,38dvh)] w-full rounded-lg border-0 bg-[#f7f7f8]"
          />
          <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-grey-600">
            <input
              type="checkbox"
              className="size-6 shrink-0 accent-primary"
              checked={checked}
              onChange={(event) => {
                setChecked(event.target.checked);
                setMissing(false);
              }}
            />
            위치기반서비스 이용약관에 동의합니다.
          </label>
          {missing && <p role="alert" className="mt-2 text-sm text-warning">위치기반서비스 이용약관에 동의해 주세요.</p>}
        </>
      )}
      {error && <p role="alert">동의를 저장하지 못했어요. 로그인과 브라우저 저장 설정을 확인해 주세요.</p>}
      <div className="mt-9 flex gap-2 font-semibold">
        <button type="button" className="min-h-12 flex-1 rounded-lg border border-grey-400" onClick={() => finish(false)}>취소</button>
        <button type="button" className="min-h-12 flex-1 rounded-lg bg-primary px-2 text-white" onClick={() => finish(true)}>
          {prompt.sharing ? "이번 위치 제공에 동의하고 계속하기" : "확인"}
        </button>
      </div>
    </dialog>
  );
}

export function LocationConsentSetting() {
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
      <button role="switch" aria-checked={agreed} type="button" onClick={toggle} className="flex w-full items-center justify-between font-semibold text-grey-700">
        위치기반서비스 이용 동의
        <span className={`flex h-6 w-11 rounded-full p-1 ${agreed ? "justify-end bg-primary" : "bg-grey-400"}`}><span className="size-4 rounded-full bg-white" /></span>
      </button>
      <p className="text-xs leading-5 text-grey-500">이 기기의 현재 계정에만 적용돼요. 철회해도 이미 전송한 위치는 전송 시점부터 최대 5분간 남아요.</p>
      <TermsLink />
      {error && <p role="alert">철회하지 못했어요. 브라우저 저장 설정을 확인해 주세요.</p>}
    </section>
  );
}
