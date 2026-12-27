"use client";

import { useId, useState } from "react";

import { Toggle } from "@/shared/components/form/Toggle";

import { refreshConsent, saveLocationConsent, saveLocationPaused, useLocationConsent } from "./consent";
import { TermsLink } from "./LocationConsent";
import { useLocationAccess } from "../components/useLocationAccess";

export function LocationConsentSetting() {
  const toggleId = useId();
  const { username, agreed, paused } = useLocationConsent();
  const { enabled, access, allow, busy, notice } = useLocationAccess(undefined, "setting");
  const [error, setError] = useState<string | null>(null);
  const needsPermission = ["blocked", "settings", "manual", "disabled", "request", "retry"].includes(access);

  function withdraw() {
    if (!username || !saveLocationConsent(username, false)) {
      setError("철회하지 못했어요. 브라우저 저장 설정을 확인해 주세요.");
      return;
    }
    setError(null);
    refreshConsent(username);
  }

  function toggle(next: boolean) {
    if (!username) return;
    setError(null);
    if (!next || (paused && agreed)) {
      if (!saveLocationPaused(username, !next)) {
        setError("위치 설정을 저장하지 못했어요. 브라우저 저장 설정을 확인해 주세요.");
        return;
      }
      refreshConsent(username);
    }
    if (next) void allow();
  }

  return (
    <section className="mt-6 flex flex-1 flex-col">
      <div className="flex items-center rounded-[10px] bg-grey-100 px-5 py-4 font-semibold text-grey-800">
        <label htmlFor={toggleId} className="flex-1 cursor-pointer py-2">위치정보 사용</label>
        <Toggle
          id={toggleId}
          label="위치정보 사용"
          checked={enabled && !needsPermission}
          toggle={toggle}
          disabled={busy || !username || (agreed && access === "unknown")}
        />
      </div>
      <p className="mt-4 text-sm text-grey-500">이 기기의 이 계정에만 적용돼요.</p>
      {error && <p role="alert">{error}</p>}
      {enabled && notice && <p role="alert">{notice}</p>}

      <div className="mt-auto flex flex-col items-start gap-3 pt-10 text-sm leading-6 text-grey-500">
        {enabled && needsPermission && (
          <p>위치정보를 사용하려면 기기의 위치 접근을 허용해 주세요.</p>
        )}
        <p>위치정보 사용을 꺼도 약관 동의 상태는 유지돼요. 이미 전송한 위치는 전송 시점부터 최대 5분간 남아요.</p>
        <TermsLink />
        {agreed && (
          <button type="button" className="py-1 underline underline-offset-4" onClick={withdraw}>
            위치기반서비스 이용 동의 철회
          </button>
        )}
      </div>
    </section>
  );
}
