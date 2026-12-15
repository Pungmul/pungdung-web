export const BRIDGE_CONTRACT_VERSION = 2;
export const AUTH_SNAPSHOT_VERSION = 2;
export const LEAVE_GUARD_ON = JSON.stringify({ type: "pungdung:guard-on" });
export const LEAVE_GUARD_OFF = JSON.stringify({ type: "pungdung:guard-off" });
export const APP_USER_AGENT = "PungdungApp";
export const APP_ACTIVE_EVENT = "pungdung:app-active";

export const THEME_EVENT = "pungdung:theme";
export type ThemePreference = "light" | "dark" | "system";
export type EffectiveTheme = Exclude<ThemePreference, "system">;
export type AppTheme = { preference: ThemePreference | null; effectiveTheme: EffectiveTheme };

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

export function resolveEffectiveTheme(preference: ThemePreference, systemDark: boolean): EffectiveTheme {
  return preference === "system" ? (systemDark ? "dark" : "light") : preference;
}

export type AuthSnapshot =
  | { status: "unknown"; username: null; verifiedAt: null }
  | { status: "authenticated"; username: string; verifiedAt: number }
  | { status: "unauthenticated"; username: null; verifiedAt: number };

export const UNKNOWN_SESSION: AuthSnapshot = { status: "unknown", username: null, verifiedAt: null };

export function isAuthSnapshot(value: unknown): value is AuthSnapshot {
  if (!value || typeof value !== "object" || !("status" in value) ||
      !("username" in value) || !("verifiedAt" in value)) return false;
  if (value.status === "unknown") return value.username === null && value.verifiedAt === null;
  if (typeof value.verifiedAt !== "number" || !Number.isFinite(value.verifiedAt)) return false;
  return value.status === "authenticated"
    ? typeof value.username === "string" && value.username.trim().length > 0
    : value.status === "unauthenticated" && value.username === null;
}

export type AppInfo = {
  appVersion: string | null;
  buildNumber: string | null;
  platform: "ios" | "android" | "other";
  bridgeVersion: number;
  capabilities: {
    appSettings?: boolean;
    theme?: boolean;
    chatStorage: boolean;
    location: boolean;
    notifications: boolean;
  };
};

export type AppBridgeState = LocationBridge & {
  getAppInfo: () => Promise<AppInfo>;
  setThemePreference: (preference: ThemePreference, mode: "initialize" | "change") => Promise<boolean>;
  openAppSettings: () => Promise<void>;
  openUrl: (href: string) => Promise<void>;
  replaceUrl: (href: string) => Promise<void>;
  goBack: () => Promise<boolean | void>;
  syncAuthSnapshot: (activation: number, snapshot: AuthSnapshot) => Promise<void>;
};

export type AppBridge = {
  getState: () => AppBridgeState;
  setState: (state: Partial<AppBridgeState>) => void;
  subscribe: (listener: (state: AppBridgeState, previous: AppBridgeState) => void) => () => void;
};

export const LOCATION_EVENT = "pungdung:location";
export type LocationPermission = {
  status: "granted" | "denied" | "undetermined";
  canAskAgain: boolean;
  servicesEnabled: boolean;
};
export type LocationFailure = "denied" | "disabled" | "unavailable" | "timeout";
export type LocationResult =
  | { ok: true; position: { latitude: number; longitude: number } }
  | { ok: false; reason: LocationFailure };
export type LocationUpdate = { activation: number; watchId: number; result: LocationResult };

export type LocationBridge = {
  getLocationPermission: () => Promise<LocationPermission>;
  requestLocationPermission: (activation: number) => Promise<LocationPermission>;
  getCurrentLocation: (activation: number) => Promise<LocationResult>;
  startLocationWatch: (activation: number, watchId: number) => Promise<boolean>;
  stopLocationWatch: (activation: number, watchId: number) => Promise<void>;
};
