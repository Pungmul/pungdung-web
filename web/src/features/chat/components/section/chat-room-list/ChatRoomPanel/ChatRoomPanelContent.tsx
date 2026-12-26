"use client";

import { useState } from "react";

import { getChoseong } from "es-hangul";

import { SearchInput } from "@/shared/components";
import { SocketSubscriptionNotice } from "@/shared/components/SocketSubscriptionNotice";

import ChatRoomPanelHeader from "./ChatRoomPanelHeader";
import ChatRoomPanelList from "./ChatRoomPanelList";
import {
  CHAT_ROOM_PANEL_CLASS_NAME,
  ChatRoomPanelSkeleton,
} from "./ChatRoomPanelSkeleton";
import { useChatRoomListIndexedDB } from "../../../../hooks/state";
import { useRoomListTopic } from "../../../../socket/useRoomListSocket";
import { useSelectFriendModal } from "../../../../store/select-friend-modal.context";

export default function ChatRoomPanelContent() {
  const topic = useRoomListTopic();
  const { rooms: chatRooms, isLoading } = useChatRoomListIndexedDB();
  const { openModalToSelectFriend } = useSelectFriendModal();

  const [isSearching, setIsSearching] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState("");

  const filteredChatRooms = isSearching
    ? chatRooms.filter((room) =>
      getChoseong(room.roomName).includes(getChoseong(searchKeyword))
    )
    : chatRooms;

  if (isLoading) {
    return <ChatRoomPanelSkeleton />;
  }

  return (
    <div className={CHAT_ROOM_PANEL_CLASS_NAME}>
      <ChatRoomPanelHeader
        totalCount={chatRooms.length}
        onStartSearch={() => setIsSearching(true)}
        onClickAddChat={openModalToSelectFriend}
      />
      {topic && <SocketSubscriptionNotice label="채팅 목록" topics={[topic]} />}
      {isSearching && (
        <div className="w-full p-2 bg-background">
          <SearchInput
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            onClose={() => {
              setSearchKeyword("");
              setIsSearching(false);
            }}
          />
        </div>
      )}
      <ChatRoomPanelList rooms={filteredChatRooms} />
    </div>
  );
}
