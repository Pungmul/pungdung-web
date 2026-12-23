import { type QueryKey, useQueryClient } from "@tanstack/react-query";

import type { BoardChange } from "@pungdung/bridge-contract";

import { recordNativeBoardChange } from "../lib/native-app-info";

export function useRefreshBoardChange() {
  const client = useQueryClient();

  return (change: BoardChange, keys: QueryKey[]) => {
    const refresh = Promise.all(keys.map(async (queryKey) => {
      await client.invalidateQueries({ queryKey });
      const active = client.getQueryCache().findAll({ queryKey, type: "active" });
      return active.every(({ state }) =>
        state.status === "success" && state.fetchStatus === "idle" && !state.isInvalidated
      );
    })).then((results) => results.every(Boolean), () => false);

    void recordNativeBoardChange(change, refresh);
  };
}
