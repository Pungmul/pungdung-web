"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";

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
    if (prompt && !dialog.current?.open) dialog.current?.showModal();
  }, [prompt]);

  if (!prompt) return null;

  function finish(accepted: boolean) {
    if (!prompt) return;
    if (accepted && (!username || (!prompt.sharing && !saveLocationConsent(username, true)))) {
      setError(true);
      return;
    }
    useLocationConsent.setState({ prompt: null });
    refreshConsent(username);
    prompt.resolve(accepted);
  }

  return (
    <dialog ref={dialog} aria-labelledby="location-title" onCancel={() => finish(false)}
      className="fixed inset-x-0 bottom-0 top-auto mx-auto w-full max-w-md rounded-t-3xl bg-background p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-grey-800 backdrop:bg-black/40 md:inset-y-0 md:my-auto md:rounded-3xl">
      <h2 id="location-title" className="text-xl font-bold">{prompt.sharing ? "번개 참가자와 위치를 공유할까요?" : "내 주변 번개를 찾아볼까요?"}</h2>
      <p className="my-4 text-sm leading-6 text-grey-600">
        {prompt.sharing
          ? "이번에 현재 좌표를 풍덩 서버에 보내면 5분간 보관돼요. 그동안 내가 참여한 번개 중 성사된 모든 모임의 참가자가 서로의 위치를 확인하기 위해 내 아이디(이메일), 좌표와 기록 시각을 조회할 수 있어요. 생성이나 참여에 실패해도 전송한 위치는 최대 5분간 남아요."
          : "현재 위치로 가까운 번개를 찾고 지도에 내 위치를 표시해요. 동의하지 않아도 학교나 기본 위치로 둘러볼 수 있어요. 동의는 이 기기에 저장되며 마이페이지에서 철회할 수 있어요."}
      </p>
      <TermsLink />
      {error && <p role="alert">동의를 저장하지 못했어요. 로그인과 브라우저 저장 설정을 확인해 주세요.</p>}
      <button type="button" className="mt-6 w-full rounded-xl bg-primary py-4 font-semibold text-white" onClick={() => finish(true)}>
        {prompt.sharing ? "이번 위치 제공에 동의하고 계속하기" : "동의하고 계속하기"}
      </button>
      <button type="button" className="mt-2 w-full py-3 text-grey-600" onClick={() => finish(false)}>나중에</button>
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
