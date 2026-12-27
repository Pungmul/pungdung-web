"use client";

import { useState } from "react";

import {
  ChatDrawer,
  ChatLightningInfoPanel,
  ChatPromotionInfoPanel,
  ChatRoomHeader,
  ChatRoomTimelinePanel,
  type ChatRoomType,
  InviteUserModal,
} from "@/features/chat";
import { User, UserProfileCardModalHost } from "@/features/user";

import { SocketSubscriptionNotice } from "@/shared/components/SocketSubscriptionNotice";

import type { ReadSignFn } from "@/features/chat/socket/read-sign.types";
import type { ReadSignTimelineMessagesRef } from "@/features/chat/socket/useRoomReadSocket";

type ChatRoomMainScreenProps = {
  roomId: string;
  title: string;
  roomType: ChatRoomType;
  lightningMeetingId: number | null;
  promotionPublicKey: string | null;
  memberCount: number;
  myUsername: string;
  readSign: ReadSignFn;
  isConnected: boolean;
  userList: User[];
  userImageMap: Record<string, string | null>;
  userNameMap: Record<string, string | null>;
  isGroupRoom: boolean;
  onBack: () => void;
  onExitChat: () => void;
  onOpenSettings: () => void;
  timelineMessagesRef?: ReadSignTimelineMessagesRef;
  holdRealtime?: boolean;
  hasAuthoritativeSnapshot?: boolean;
  isSyncFailed?: boolean;
  snapshotCycle?: number;
  readBlockedRef?: React.RefObject<boolean>;
};

export function ChatRoomMainScreen({
  roomId,
  title,
  roomType,
  lightningMeetingId,
  promotionPublicKey,
  memberCount,
  myUsername,
  readSign,
  isConnected,
  userList,
  userImageMap,
  userNameMap,
  isGroupRoom,
  onBack,
  onExitChat,
  onOpenSettings,
  timelineMessagesRef,
  holdRealtime = false,
  hasAuthoritativeSnapshot = false,
  isSyncFailed = false,
  snapshotCycle = 0,
  readBlockedRef,
}: ChatRoomMainScreenProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [inviteUserModalOpen, setInviteUserModalOpen] = useState(false);

  return (
    <>
      <div className="h-full min-h-0 grid grid-rows-[auto_minmax(0,1fr)]">
        <div className="shrink-0">
          <ChatRoomHeader
            title={title}
            roomType={roomType}
            group={isGroupRoom}
            memberCount={memberCount}
            onBack={onBack}
            onOpenDrawer={() => setDrawerOpen(true)}
          />
          <SocketSubscriptionNotice
            label="채팅방"
            topics={[`/sub/chat/message/${roomId}`, `/sub/chat/read/${roomId}`, `/sub/chat/alarm/${roomId}`]}
          />
          {lightningMeetingId != null ? (
            <ChatLightningInfoPanel meetingId={lightningMeetingId} />
          ) : null}
          {promotionPublicKey != null ? (
            <ChatPromotionInfoPanel publicKey={promotionPublicKey} />
          ) : null}
        </div>

        <ChatRoomTimelinePanel
          roomId={roomId}
          {...(myUsername ? { myInfo: { username: myUsername } } : {})}
          {...(timelineMessagesRef ? { timelineMessagesRef } : {})}
          readSign={readSign}
          isConnected={isConnected}
          holdRealtime={holdRealtime}
          hasAuthoritativeSnapshot={hasAuthoritativeSnapshot}
          isSyncFailed={isSyncFailed}
          snapshotCycle={snapshotCycle}
          {...(readBlockedRef ? { readBlockedRef } : {})}
          userList={userList}
          userImageMap={userImageMap}
          userNameMap={userNameMap}
        />
      </div>

      <UserProfileCardModalHost />

      <ChatDrawer
        drawerOpen={drawerOpen}
        onExitChat={onExitChat}
        userList={userList}
        onClose={() => setDrawerOpen(false)}
        onInviteUser={() => setInviteUserModalOpen(true)}
        onOpenSettings={() => {
          setDrawerOpen(false);
          onOpenSettings();
        }}
      />
      <InviteUserModal
        roomId={roomId}
        currentUsernames={userList.map((user) => user.username)}
        isGroupRoom={isGroupRoom}
        myUsername={myUsername}
        isOpen={inviteUserModalOpen}
        onClose={() => {
          setInviteUserModalOpen(false);
        }}
      />
    </>
  );
}
