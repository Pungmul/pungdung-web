import { v4 as uuidv4 } from "uuid";
import type { messageCallbackType, StompSubscription } from "@stomp/stompjs";

import { SUBSCRIPTION_RECEIPT_TIMEOUT_MS } from "./constants";

const receiptDeadlines = new WeakMap<StompSubscription, number>();

// 같은 워커를 쓰는 여러 탭이 재시도해도 새 구독의 확인 대기 시간은 보장한다.
export function releaseExpiredSubscription(subscription: StompSubscription): boolean {
  const deadline = receiptDeadlines.get(subscription);
  if (deadline === undefined || Date.now() < deadline) return false;
  subscription.unsubscribe();
  receiptDeadlines.delete(subscription);
  return true;
}

type ReceiptStompClient = {
  watchForReceipt: (receiptId: string, callback: () => void) => void;
  subscribe: (
    destination: string,
    callback: messageCallbackType,
    headers: { receipt: string }
  ) => StompSubscription;
};

/**
 * `watchForReceipt`를 `SUBSCRIBE`보다 먼저 등록한다.
 * 구독 객체가 현재 연결의 등록값과 같을 때만 확인 콜백을 호출한다.
 */
export function subscribeTopicWithReceipt(options: {
  client: ReceiptStompClient;
  topic: string;
  onMessage: messageCallbackType;
  track: (subscription: StompSubscription) => void;
  isCurrent: (subscription: StompSubscription) => boolean;
  onConfirmed: () => void;
}): StompSubscription {
  const receiptId = uuidv4();
  let subscription: StompSubscription | null = null;
  let receiptSeen = false;
  let confirmed = false;

  const tryConfirm = () => {
    if (confirmed || subscription == null || !receiptSeen) {
      return;
    }
    if (!options.isCurrent(subscription)) {
      return;
    }
    confirmed = true;
    receiptDeadlines.delete(subscription);
    options.onConfirmed();
  };

  options.client.watchForReceipt(receiptId, () => {
    receiptSeen = true;
    tryConfirm();
  });

  subscription = options.client.subscribe(
    options.topic,
    (message) => {
      if (subscription == null || !options.isCurrent(subscription)) {
        return;
      }
      options.onMessage(message);
    },
    { receipt: receiptId }
  );
  receiptDeadlines.set(subscription, Date.now() + SUBSCRIPTION_RECEIPT_TIMEOUT_MS);
  options.track(subscription);
  tryConfirm();
  return subscription;
}
