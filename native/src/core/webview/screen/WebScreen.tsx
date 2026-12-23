import { useCallback, useState, useSyncExternalStore, type ReactElement } from "react";

import { useStackBack } from "../../navigation/useStackBack";
import { resolveWebTarget } from "../../navigation/web-target";
import { session } from "../../session";
import { RecoveryView, type Failure } from "../components/RecoveryView";
import { SessionWebView } from "../components/SessionWebView";
import { createDocumentRecovery } from "../lib/document-recovery";

type WebScreenProps = {
  target: string;
  onLoadEnd?: (path: string | null) => void;
  renderSkeleton?: (target: string) => ReactElement | null;
};

export function WebScreen(props: WebScreenProps) {
  useStackBack();
  const generation = useSyncExternalStore(session.subscribe, () => session.getSnapshot().generation);
  const target = resolveWebTarget(props.target) ?? "/home";
  return <RecoverableScreen key={generation + ":" + target} {...props} target={target} />;
}

function RecoverableScreen({ target, onLoadEnd, renderSkeleton }: WebScreenProps) {
  const [history] = useState(() => createDocumentRecovery(target));
  const [error, setError] = useState<{ failure: Failure; recover: boolean } | null>(null);
  const [source, setSource] = useState(target);
  const retry = useCallback(() => {
    setSource(history.current());
    setError(null);
  }, [history]);

  if (error) return <RecoveryView {...error} retry={retry} />;
  return (
    <SessionWebView
      target={source}
      skeleton={renderSkeleton?.(source) ?? null}
      onAddress={history.observe}
      onLoadEnd={onLoadEnd}
      fail={failure => {
        setError({ failure, recover: failure === "renderer" && history.canRestore(Date.now()) });
        onLoadEnd?.(null);
      }}
    />
  );
}
