import { isTransientTarget, resolveWebTarget } from "../../navigation/web-target";

function restoreTarget(url: string) {
  const target = resolveWebTarget(url);
  return target && isTransientTarget(target) ? "/login" : target;
}

export function createDocumentRecovery(initial: string) {
  let last = restoreTarget(initial) ?? "/home";
  let lastCrash: number | undefined;
  return {
    observe(url: string) {
      const target = restoreTarget(url);
      if (target) last = target;
    },
    current: () => last,
    canRestore(now: number) {
      const allow = lastCrash === undefined || now - lastCrash >= 30000;
      lastCrash = now;
      return allow;
    },
  };
}

type Connection = { isConnected?: boolean; isInternetReachable?: boolean };
type Network = {
  addNetworkStateListener(listener: (state: Connection) => void): { remove(): void };
  getNetworkStateAsync(): Promise<Connection>;
};

export function observeConnectivity(network: Network, onChange: (online: boolean) => void) {
  let disposed = false;
  let receivedEvent = false;
  function update(state: Connection) {
    if (disposed) return;
    if (state.isConnected === false || state.isInternetReachable === false) onChange(false);
    else if (state.isConnected) onChange(true);
  }
  const subscription = network.addNetworkStateListener(state => {
    receivedEvent = true;
    update(state);
  });
  void network.getNetworkStateAsync().then(initial => {
    // 연결 변경 알림이 이미 왔다면 늦은 초기 조회로 덮어쓰지 않는다.
    if (!receivedEvent) update(initial);
  }).catch(() => { /* 초기 조회 실패 후에도 변경 알림은 유지한다. */ });
  return () => {
    disposed = true;
    subscription.remove();
  };
}
