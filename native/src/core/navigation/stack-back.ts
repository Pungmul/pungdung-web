// JS Stack은 닫히는 카드가 제거되기 전에 아래 WebView에 포커스를 넘긴다.
export function createStackBack(
  isActive: (activation: number) => boolean,
  goBack: () => boolean,
  nextFrame: (callback: () => void) => void
) {
  const closing = new Set<string>();
  let settled: Promise<void> | undefined;
  let release: (() => void) | undefined;
  let pending: { activation: number; result: Promise<boolean> } | undefined;

  return {
    start(key: string) {
      closing.add(key);
      settled ??= new Promise<void>(resolve => { release = resolve; });
    },
    finish(key: string) {
      if (!closing.delete(key) || closing.size) return;
      // transitionEnd 콜백이 끝나야 카드가 제거된다. 같은 프레임의 요청도 기다린다.
      nextFrame(() => {
        if (closing.size) return;
        release?.();
        release = undefined;
        settled = undefined;
        pending = undefined;
      });
    },
    request(activation: number) {
      if (!isActive(activation)) return false;
      if (!settled) return goBack();
      if (pending?.activation === activation) return pending.result;
      const result = settled.then(() => isActive(activation) && goBack());
      pending = { activation, result };
      return result;
    },
  };
}
