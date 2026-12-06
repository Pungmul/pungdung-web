"use client";

import { useEffect, useRef } from 'react';

import { clearChatCache } from "@/features/chat";

import { Spinner } from '@/shared/components';

import { resetClientSession } from './reset-client-session';

import { useLogoutActions } from '@/features/auth/hooks/actions';

export default function Logout() {
  const { logout } = useLogoutActions(resetClientSession, clearChatCache);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void logout();
  }, [logout]);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="flex flex-col items-center justify-center gap-4">
        <Spinner />
        <p className="text-gray-600">로그아웃 중...</p>
      </div>
    </div>
  );
}