import { v5 as uuidv5 } from "uuid";

const SOCKET_WORKER_NAMESPACE = uuidv5("pungdung-jal-doeja", uuidv5.DNS);
// 만료 구독 교체를 지원하지 않는 기존 워커와 새 탭을 분리한다.
const SOCKET_WORKER_NAME_PREFIX = "pungdung-socket-v2-";

export function createSharedWorkerName(url: string): string {
  const endpoint = new URL(url, globalThis.location?.origin).href;
  return `${SOCKET_WORKER_NAME_PREFIX}${uuidv5(endpoint, SOCKET_WORKER_NAMESPACE)}`;
}
