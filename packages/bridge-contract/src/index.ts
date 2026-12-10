export const BRIDGE_CONTRACT_VERSION = 1;

export type AppInfo = {
  appVersion: string | null;
  buildNumber: string | null;
  platform: "ios" | "android" | "other";
  bridgeVersion: number;
  capabilities: {
    chatStorage: boolean;
    location: boolean;
    notifications: boolean;
  };
};

export type AppBridgeState = {
  getAppInfo: () => Promise<AppInfo>;
};

export type AppBridge = {
  getState: () => AppBridgeState;
  setState: (state: Partial<AppBridgeState>) => void;
  subscribe: (listener: (state: AppBridgeState, previous: AppBridgeState) => void) => () => void;
};
