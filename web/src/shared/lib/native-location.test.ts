import { beforeEach, describe, expect, it, vi } from "vitest";

import { createLocationManager } from "../../../../native/src/permission/location/location-manager";

const gps = {
  hasServicesEnabledAsync: vi.fn(),
  getForegroundPermissionsAsync: vi.fn(),
  requestForegroundPermissionsAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
  watchPositionAsync: vi.fn(),
  Accuracy: { High: 4 },
};

const granted = { status: "granted", granted: true, canAskAgain: true };
const sample = { coords: { latitude: 37, longitude: 127, altitude: 15 } };

describe("네이티브 위치 관리자", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    gps.hasServicesEnabledAsync.mockResolvedValue(true);
    gps.getForegroundPermissionsAsync.mockResolvedValue(granted);
  });

  it("권한을 조회해도 요청창을 열지 않고 사용자 요청은 하나로 합친다", async () => {
    const manager = createLocationManager(async () => gps);
    manager.activate(1, vi.fn());
    gps.getForegroundPermissionsAsync.mockResolvedValue({ status: "undetermined", canAskAgain: true });
    gps.requestForegroundPermissionsAsync.mockResolvedValue(granted);
    await manager.methods.getLocationPermission();
    expect(gps.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    await Promise.all([manager.methods.requestLocationPermission(1), manager.methods.requestLocationPermission(1)]);
    expect(gps.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("위치 서비스 꺼짐과 권한 거절을 구분하고 재요청 불가 상태를 지킨다", async () => {
    const manager = createLocationManager(async () => gps);
    manager.activate(1, vi.fn());
    gps.hasServicesEnabledAsync.mockResolvedValueOnce(false);
    expect(await manager.methods.getCurrentLocation(1)).toEqual({ ok: false, reason: "disabled" });
    gps.getForegroundPermissionsAsync.mockResolvedValue({ status: "denied", canAskAgain: false });
    await manager.methods.requestLocationPermission(1);
    expect(await manager.methods.getCurrentLocation(1)).toEqual({ ok: false, reason: "denied" });
    expect(gps.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(gps.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("권한이 있는 단건 조회와 구독은 Android 위치 정확도 설정창을 열지 않는다", async () => {
    const manager = createLocationManager(async () => gps);
    manager.activate(1, vi.fn());
    gps.getCurrentPositionAsync.mockResolvedValue(sample);
    gps.watchPositionAsync.mockResolvedValue({ remove: vi.fn() });

    await manager.methods.getCurrentLocation(1);
    await manager.methods.startLocationWatch(1, 1);

    const options = { accuracy: gps.Accuracy.High, mayShowUserSettingsDialog: false };
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledWith(options);
    expect(gps.watchPositionAsync).toHaveBeenCalledWith(options, expect.any(Function), expect.any(Function));
  });

  it("단건 조회는 위경도만 반환하고 5초를 넘기면 시간 초과를 반환한다", async () => {
    const manager = createLocationManager(async () => gps);
    manager.activate(1, vi.fn());
    gps.getCurrentPositionAsync.mockResolvedValueOnce(sample).mockReturnValue(new Promise(() => {}));
    expect(await manager.methods.getCurrentLocation(1)).toEqual({ ok: true, position: { latitude: 37, longitude: 127 } });
    vi.useFakeTimers();
    try {
      const request = manager.methods.getCurrentLocation(1);
      await vi.advanceTimersByTimeAsync(5001);
      expect(await request).toEqual({ ok: false, reason: "timeout" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("화면 교체 후 이전 구독의 늦은 좌표와 종료 요청을 무시한다", async () => {
    const manager = createLocationManager(async () => gps);
    const send = vi.fn();
    const remove = vi.fn();
    gps.watchPositionAsync.mockResolvedValue({ remove });
    manager.activate(1, send);
    await manager.methods.startLocationWatch(1, 1);
    manager.activate(2, send);
    await manager.methods.startLocationWatch(2, 1);
    await manager.methods.stopLocationWatch(1, 1);
    gps.watchPositionAsync.mock.calls[0]?.[1](sample);
    gps.watchPositionAsync.mock.calls[1]?.[1](sample);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ activation: 2 }));
    manager.deactivate(2);
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("구독 생성 중 화면을 닫으면 생성 직후 해제한다", async () => {
    const manager = createLocationManager(async () => gps);
    const remove = vi.fn();
    manager.activate(1, vi.fn());
    gps.watchPositionAsync.mockImplementation(async () => {
      manager.deactivate(1);
      return { remove };
    });
    expect(await manager.methods.startLocationWatch(1, 1)).toBe(false);
    expect(remove).toHaveBeenCalledOnce();
  });
});
