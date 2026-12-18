import type { LocationBridge, LocationPermission, LocationResult, LocationUpdate } from "@pungdung/bridge-contract";

type LocationObject = { coords: { latitude: number; longitude: number } };
type LocationOptions = { accuracy: number; mayShowUserSettingsDialog: boolean };
type LocationSubscription = { remove: () => void };
type Permission = Omit<LocationPermission, "servicesEnabled"> & { granted: boolean };
type LocationModule = {
  Accuracy: { High: number };
  hasServicesEnabledAsync(): Promise<boolean>;
  getForegroundPermissionsAsync(): Promise<Permission>;
  requestForegroundPermissionsAsync(): Promise<Permission>;
  getCurrentPositionAsync(options: LocationOptions): Promise<LocationObject>;
  watchPositionAsync(
    options: LocationOptions,
    receive: (value: LocationObject) => void,
    onError: () => void
  ): Promise<LocationSubscription>;
};

function gpsOptions(location: LocationModule): LocationOptions {
  return { accuracy: location.Accuracy.High, mayShowUserSettingsDialog: false };
}

function position({ coords: { latitude, longitude } }: LocationObject): LocationResult {
  return { ok: true, position: { latitude, longitude } };
}

const unavailable: LocationResult = { ok: false, reason: "unavailable" };

export function createLocationManager(loadLocationModule: () => Promise<LocationModule>) {
  async function permission(requestFrom?: number): Promise<LocationPermission> {
    const location = await loadLocationModule();
    const servicesEnabled = await location.hasServicesEnabledAsync();
    let state = await location.getForegroundPermissionsAsync();
    if (requestFrom !== undefined && screen?.id === requestFrom && servicesEnabled && !state.granted && state.canAskAgain) {
      state = await location.requestForegroundPermissionsAsync();
    }
    return { status: state.status, canAskAgain: state.canAskAgain, servicesEnabled };
  }

  let screen: { id: number; send: (update: LocationUpdate) => void } | undefined;
  let watch: { id: number; subscription?: LocationSubscription } | undefined;
  let prompt: Promise<LocationPermission> | undefined;

  function stop() {
    const previous = watch;
    watch = undefined;
    previous?.subscription?.remove();
  }

  const methods: LocationBridge = {
    getLocationPermission: () => permission(),
    async requestLocationPermission(id) {
      if (!screen || screen.id !== id) throw new Error("비활성 화면입니다.");
      prompt ??= permission(id).finally(() => { prompt = undefined; });
      return prompt;
    },
    async getCurrentLocation(id) {
      if (!screen || screen.id !== id) return unavailable;
      const state = await permission();
      if (!state.servicesEnabled) return { ok: false, reason: "disabled" };
      if (state.status !== "granted") return { ok: false, reason: "denied" };
      const location = await loadLocationModule();
      if (!screen || screen.id !== id) return unavailable;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          location.getCurrentPositionAsync(gpsOptions(location)).then(position),
          new Promise<LocationResult>((resolve) => {
            timer = setTimeout(() => resolve({ ok: false, reason: "timeout" }), 5000);
          }),
        ]);
        return screen?.id === id ? result : unavailable;
      } catch {
        return unavailable;
      } finally {
        clearTimeout(timer);
      }
    },
    async startLocationWatch(id, watchId) {
      if (!screen || screen.id !== id || !Number.isSafeInteger(watchId)) return false;
      const owner = screen;
      stop();
      const next = { id: watchId };
      watch = next;
      const send = (result: LocationResult) => {
        if (watch === next && screen === owner) owner.send({ activation: id, watchId, result });
      };
      try {
        const state = await permission();
        const location = await loadLocationModule();
        if (watch !== next) return false;
        if (!state.servicesEnabled || state.status !== "granted") {
          stop();
          return false;
        }
        const subscription = await location.watchPositionAsync(
          gpsOptions(location),
          (value) => send(position(value)),
          () => send(unavailable)
        );
        if (watch !== next) {
          subscription.remove();
          return false;
        }
        watch.subscription = subscription;
        return true;
      } catch {
        if (watch === next) stop();
        return false;
      }
    },
    async stopLocationWatch(id, watchId) {
      if (screen?.id === id && watch?.id === watchId) stop();
    },
  };

  return {
    methods,
    activate(id: number, send: (update: LocationUpdate) => void) {
      stop();
      screen = { id, send };
    },
    deactivate(id: number | null) {
      if (!screen || screen.id !== id) return;
      screen = undefined;
      stop();
    },
  };
}
