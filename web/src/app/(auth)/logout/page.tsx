"use client";

import { useCallback, useEffect, useRef, useState } from 'react';

import { clearChatCache } from "@/features/chat";

import { Button, Spinner } from '@/shared/components';

import { resetClientSession } from './reset-client-session';

import { useLogoutActions } from '@/features/auth/hooks/actions';

export default function Logout() {
  const { logout } = useLogoutActions(resetClientSession, clearChatCache);
  const started = useRef(false);
  const inFlight = useRef(false);
  const [failed, setFailed] = useState(false);

  const attemptLogout = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setFailed(false);
    try {
      if (!await logout()) setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
    }
  }, [logout]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void attemptLogout();
  }, [attemptLogout]);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="flex flex-col items-center justify-center gap-4">
        {failed ? (
          <>
            <p role="alert" className="text-gray-600">로그아웃하지 못했어요. 다시 시도해 주세요.</p>
            <Button type="button" onClick={() => void attemptLogout()}>다시 시도</Button>
          </>
        ) : (
          <>
            <Spinner />
            <p className="text-gray-600">로그아웃 중...</p>
          </>
        )}
      </div>
    </div>
  );
}
