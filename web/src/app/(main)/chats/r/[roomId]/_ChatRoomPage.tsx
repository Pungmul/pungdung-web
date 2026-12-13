"use client";

import { useRef, useState } from "react";
import { use } from "react";
import { useParams, useRouter } from "next/navigation";

import { useQuery } from "@tanstack/react-query";

import { useSocketConnection } from "@pungdung/worker-socket-bridge/react";
import { AnimatePresence } from "framer-motion";

import {
  chatQueries,
  useChatRoomDisplayOverride,
  useChatRoomForegroundReconciliation,
  useChatRoomMessageSubscription,
  useChatRoomTitle,
  useChatRoomUserMaps,
  useExitChatRoom,
  useRoomReadSocket,
} from "@/features/chat";
import { myPageQueries } from "@/features/my-page";

import { Conditional } from "@/shared";
import { useBodyScrollLock, useViewportHeightVar } from "@/shared/hooks";
import { goBackInNative } from "@/shared/lib/native-app-info";

import { ChatRoomMainScreen } from "./_ChatRoomMainScreen";
import { ChatRoomSettingScreen } from "./_ChatRoomSettingScreen";

import type { ReadSignTimelineMessagesRef } from "@/features/chat/socket/useRoomReadSocket";

type ChatRoomActiveScreen = "main" | "settings";

type ChatRoomPageProps = {
  decodedUsernamePromise: Promise<string | undefined>;
};

export function ChatRoomPage({ decodedUsernamePromise }: ChatRoomPageProps) {
  const { roomId } = useParams();
  const router = useRouter();
  const decodedUsername = use(decodedUsernamePromise);
  const { data: myInfo } = useQuery(myPageQueries.info());
  const myUsername =
    decodedUsername ?? myInfo?.username ?? "";

  const isConnected = useSocketConnection();
  const { isMessageTopicReady } = useChatRoomMessageSubscription({
    roomId: typeof roomId === "string" ? roomId : "",
    isConnected,
  });

  const [activeScreen, setActiveScreen] =
    useState<ChatRoomActiveScreen>("main");

  const timelineMessagesRef = useRef<ReadSignTimelineMessagesRef["current"]>([]);
  const readBlockedRef = useRef(true);
  const { readSign } = useRoomReadSocket(roomId as string, {
    timelineMessagesRef,
    readBlockedRef,
  });
  const { exitChatRoom } = useExitChatRoom({ roomId: roomId as string });

  const { holdRealtime, hasAuthoritativeSnapshot, isSyncFailed, snapshotCycle } = useChatRoomForegroundReconciliation({
    roomId: roomId as string,
    readSign,
    isConnected,
    timelineMessagesRef,
    isMessageTopicReady,
    readBlockedRef,
  });
  useBodyScrollLock(true);

  const mainRef = useRef<HTMLElement>(null);
  useViewportHeightVar(mainRef, {
    syncHtml: true,
    chatRoomLayout: true,
  });

  const { data: chatRoomData } = useQuery(
    chatQueries.room(roomId as string),
  );

  const { override } = useChatRoomDisplayOverride(roomId as string);
  const { title } = useChatRoomTitle({
    chatRoomData,
    ...(override?.roomName ? { roomNameOverride: override.roomName } : {}),
  });
  const { userList, userImageMap, userNameMap } = useChatRoomUserMaps({
    chatRoomData,
  });

  const roomType = chatRoomData?.chatRoomInfo.type ?? "NORMAL";
  const memberCount = chatRoomData?.userInfoList.length ?? 0;
  const relatedId = chatRoomData?.chatRoomInfo.relatedId;
  const lightningMeetingId =
    roomType === "LIGHTNING" && relatedId != null
      ? Number(relatedId)
      : null;
  const promotionPublicKey =
    roomType === "PERFORMANCE" &&
    typeof relatedId === "string" &&
    relatedId.length > 0
      ? relatedId
      : null;

  return (
    <AnimatePresence mode="wait">
      <main
        id="chat-room-main"
        ref={mainRef}
        className="relative h-full min-h-0 overflow-hidden bg-background max-md:h-[var(--app-height,100dvh)]"
      >
        <Conditional
          value={activeScreen}
          cases={{
            main: <ChatRoomMainScreen
              roomId={roomId as string}
              title={title}
              roomType={roomType}
              lightningMeetingId={lightningMeetingId}
              promotionPublicKey={promotionPublicKey}
              memberCount={memberCount}
              myUsername={myUsername}
              readSign={readSign}
              isConnected={isConnected}
              userList={userList}
              userImageMap={userImageMap}
              userNameMap={userNameMap}
              isGroupRoom={chatRoomData?.chatRoomInfo.group ?? false}
              onBack={() => {
                void goBackInNative().then((result) => {
                  if (result === "unavailable") router.push("/chats/r/inbox");
                });
              }}
              onExitChat={exitChatRoom}
              onOpenSettings={() => setActiveScreen("settings")}
              timelineMessagesRef={timelineMessagesRef}
              holdRealtime={holdRealtime}
              hasAuthoritativeSnapshot={hasAuthoritativeSnapshot}
              isSyncFailed={isSyncFailed}
              snapshotCycle={snapshotCycle}
              readBlockedRef={readBlockedRef}
            />,
            settings: <ChatRoomSettingScreen
              roomId={roomId as string}
              defaultRoomName={chatRoomData?.chatRoomInfo.roomName ?? ""}
              defaultProfileImageUrl={
                chatRoomData?.chatRoomInfo.profileImageUrl ?? null
              }
              onBack={() => setActiveScreen("main")}
            />,
          }}
          fallback={null}
        />
      </main>
    </AnimatePresence>
  );
}
