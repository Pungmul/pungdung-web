import type { BoardChangesBridge } from "./board-change";
import type { BoardLayouts } from "./board-layout";

export * from "./board-layout";
export * from "./board-change";

export const BRIDGE_CONTRACT_VERSION = 9;
export const DEVICE_ACTION_VERSION = 8;
export const MAX_WORKBOOK_BYTES = 8 * 1024 * 1024;
export type ShareContent =
  | { kind: "link" | "image"; url: string }
  | { kind: "workbook"; name: string; base64: string };
export type MapDestination = {
  provider: "naver" | "kakao";
  title: string;
  latitude: number;
  longitude: number;
};
export const CLOSE_MODAL_EVENT = "pungdung:close-modal";
export const MODAL_OPEN = (image: boolean) => JSON.stringify({ type: "pungdung:modal", image });
export const MODAL_CLOSED = JSON.stringify({ type: "pungdung:modal-closed" });
export const SAVE_IMAGE_VERSION = 6;
export type SaveImageResult = "saved" | "denied" | "blocked" | "inactive" | "busy" | "failed";
export const TOAST_VERSION = 4;
export const MAX_TOAST_COUNT = 5;
export type ToastItem = {
  id: string;
  message: string;
  type: "success" | "error" | "warning" | "info";
  duration: number;
};
export type ToastCommand = { action: "show"; toast: ToastItem } | { action: "hide"; id?: string };

export const APP_SNAPSHOT_VERSION = 3;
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

// Next는 IMAGE_HOSTNAME을 빌드 시 주입하고 Expo는 공개 환경 변수를 사용한다.
export function isServiceImageUrl(url: URL) {
  const host = process.env.EXPO_PUBLIC_IMAGE_HOSTNAME ?? "pungmul-s3-bucket.s3.ap-northeast-2.amazonaws.com";
  return /^[a-z0-9.-]+$/.test(host) && url.protocol === "https:" && url.host === host &&
    !url.username && !url.password;
}

// 웹의 Next Image와 동일하게 서비스 내부 경로와 프로필 버킷만 허용한다.
export function isProfileImageUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value || value !== value.trim()) return false;
  try {
    if (value.startsWith("/")) {
      return !value.startsWith("//") && new URL(value, "https://app.pungdung.kr").origin === "https://app.pungdung.kr";
    }
    return isServiceImageUrl(new URL(value));
  } catch {
    return false;
  }
}

export type AuthSnapshot =
  | { status: "unknown"; username: null; verifiedAt: null }
  | { status: "authenticated"; username: string; verifiedAt: number }
  | { status: "unauthenticated"; username: null; verifiedAt: number };

export type ProfileSnapshot = { profileImageUrl: string | null };
export type AppSnapshot = {
  auth: AuthSnapshot;
  profile: ProfileSnapshot | null;
};

export const UNKNOWN_SESSION: AppSnapshot = {
  auth: { status: "unknown", username: null, verifiedAt: null },
  profile: null,
};

export function isAuthSnapshot(value: unknown): value is AuthSnapshot {
  if (!value || typeof value !== "object" || !("status" in value) ||
      "profileImageUrl" in value || !("username" in value) || !("verifiedAt" in value)) return false;
  if (value.status === "unknown") return value.username === null && value.verifiedAt === null;
  if (typeof value.verifiedAt !== "number" || !Number.isFinite(value.verifiedAt)) return false;
  return value.status === "authenticated"
    ? typeof value.username === "string" && value.username.trim().length > 0
    : value.status === "unauthenticated" && value.username === null;
}

export function isAppSnapshot(value: unknown): value is AppSnapshot {
  if (!value || typeof value !== "object" || !("auth" in value) ||
      !isAuthSnapshot(value.auth) || !("profile" in value)) return false;
  if (value.auth.status !== "authenticated") return value.profile === null;
  const profile = value.profile;
  return profile !== null && typeof profile === "object" && "profileImageUrl" in profile &&
    (profile.profileImageUrl === null || isProfileImageUrl(profile.profileImageUrl));
}

export type AppInfo = {
  appVersion: string | null;
  buildNumber: string | null;
  platform: "ios" | "android" | "other";
  bridgeVersion: number;
  capabilities: {
    appSettings?: boolean;
    theme?: boolean;
    toast?: boolean;
    boardLayouts?: boolean;
    boardChanges?: boolean;
    saveImage?: boolean;
    shareLink?: boolean;
    shareFile?: boolean;
    openMap?: boolean;
    chatStorage: boolean;
    location: boolean;
    notifications: boolean;
  };
};

export type AppBridgeState = LocationBridge & BoardChangesBridge & {
  getAppInfo: () => Promise<AppInfo>;
  prepareBoardLayouts: (activation: number, layouts: BoardLayouts) => Promise<void>;
  updateToast: (activation: number, command: ToastCommand) => Promise<void>;
  setThemePreference: (preference: ThemePreference, mode: "initialize" | "change") => Promise<boolean>;
  openAppSettings: (activation?: number) => Promise<void>;
  share: (activation: number, content: ShareContent) => Promise<void>;
  openMap: (activation: number, destination: MapDestination) => Promise<void>;
  saveImage: (activation: number, url: string) => Promise<SaveImageResult>;
  openUrl: (href: string, activation?: number) => Promise<void>;
  replaceUrl: (href: string, activation?: number) => Promise<void>;
  goBack: (activation?: number) => Promise<boolean | void>;
  syncAppSnapshot: (activation: number, snapshot: AppSnapshot) => Promise<void>;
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
