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

  function openHome() {
    const manager = createLocationManager(async () => gps);
    manager.activate(1, vi.fn(), () => "/home");
    gps.getCurrentPositionAsync.mockResolvedValue({
      coords: { ...sample.coords, accuracy: 15 }, timestamp: Date.now(),
    });
    return manager;
  }

  it("홈에서 번개 탭으로 전환하면 권한을 다시 확인하고 첫 조회에만 최근 위치를 전달한다", async () => {
    const manager = openHome();
    const home = await manager.methods.getCurrentLocation(1);
    manager.deactivate(1, "blur");
    manager.activate(2, vi.fn(), () => "/lightning");
    manager.prepareLightningLocation(2);
    expect(await manager.methods.getCurrentLocation(2)).toEqual(home);
    expect(gps.getForegroundPermissionsAsync).toHaveBeenCalledTimes(2);
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledOnce();
    await manager.methods.getCurrentLocation(2);
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledTimes(2);
    expect(gps.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("다른 탭에서는 측정하지 않고 번개 탭 전환 때 시작한 측정만 첫 브리지 요청에 전달한다", async () => {
    const manager = openHome();
    manager.prepareLightningLocation(1);
    expect(gps.getForegroundPermissionsAsync).not.toHaveBeenCalled();
    manager.activate(2, vi.fn(), () => "/lightning");
    manager.prepareLightningLocation(2);
    await vi.waitFor(() => expect(gps.getCurrentPositionAsync).toHaveBeenCalledOnce());
    expect(await manager.methods.getCurrentLocation(2)).toEqual({
      ok: true, position: { latitude: 37, longitude: 127 },
    });
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledOnce();
    await manager.methods.getCurrentLocation(2);
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledTimes(2);
  });

  it("번개 탭 진입 직후 화면을 떠나면 준비 중이던 좌표를 다음 화면에서 사용하지 않는다", async () => {
    const manager = openHome();
    manager.activate(2, vi.fn(), () => "/lightning");
    manager.prepareLightningLocation(2);
    manager.deactivate(2, "blur");
    manager.activate(3, vi.fn(), () => "/lightning");
    expect(await manager.methods.getCurrentLocation(2)).toEqual({ ok: false, reason: "unavailable" });
    expect(await manager.methods.getCurrentLocation(3)).toMatchObject({ ok: true });
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledOnce();
  });

  it("번개 화면이 준비되는 사이 권한이 취소되면 미리 받은 좌표도 전달하지 않는다", async () => {
    const manager = openHome();
    manager.activate(2, vi.fn(), () => "/lightning");
    manager.prepareLightningLocation(2);
    await vi.waitFor(() => expect(gps.getCurrentPositionAsync).toHaveBeenCalledOnce());
    gps.getForegroundPermissionsAsync.mockResolvedValue({ status: "denied", granted: false });
    expect(await manager.methods.getCurrentLocation(2)).toEqual({ ok: false, reason: "denied" });
    expect(gps.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("번개 탭이 먼저 활성화되면 뒤늦은 홈 비활성화로 전달할 위치를 잃지 않는다", async () => {
    const manager = openHome();
    const home = await manager.methods.getCurrentLocation(1);
    manager.activate(2, vi.fn(), () => "/lightning");
    manager.deactivate(1, "blur");
    manager.prepareLightningLocation(2);
    expect(await manager.methods.getCurrentLocation(2)).toEqual(home);
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledOnce();
  });

  it("탭 전환을 기다리는 동안 5초가 지난 좌표는 다시 측정한다", async () => {
    vi.useFakeTimers();
    try {
      const manager = openHome();
      await manager.methods.getCurrentLocation(1);
      manager.deactivate(1, "blur");
      manager.activate(2, vi.fn(), () => "/lightning");
      await vi.advanceTimersByTimeAsync(5000);
      await manager.methods.getCurrentLocation(2);
      expect(gps.getCurrentPositionAsync).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("홈에서 위치가 오기 전에 번개로 이동하면 늦게 도착한 홈 응답을 버린다", async () => {
    const manager = openHome();
    let finish!: (value: typeof sample) => void;
    gps.getCurrentPositionAsync.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const home = manager.methods.getCurrentLocation(1);
    await vi.waitFor(() => expect(gps.getCurrentPositionAsync).toHaveBeenCalledOnce());
    manager.activate(2, vi.fn(), () => "/lightning");
    finish(sample);
    expect(await home).toEqual({ ok: false, reason: "unavailable" });
    await manager.methods.getCurrentLocation(2);
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledTimes(2);
  });

  it("홈을 떠난 뒤 권한이 취소되면 번개 탭에 좌표를 전달하지 않는다", async () => {
    const manager = openHome();
    await manager.methods.getCurrentLocation(1);
    manager.deactivate(1, "blur");
    manager.activate(2, vi.fn(), () => "/lightning");
    gps.getForegroundPermissionsAsync.mockResolvedValueOnce({ status: "denied", granted: false });
    expect(await manager.methods.getCurrentLocation(2)).toEqual({ ok: false, reason: "denied" });
    await manager.methods.getCurrentLocation(2);
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["기기에서 오래된 좌표를 받으면", 5001, 10],
    ["정확도가 낮으면", 0, 150],
    ["측정 시각이 미래이면", -60000, 10],
  ] as const)("%s 번개 탭에서 새 위치를 조회한다", async (_, age, accuracy) => {
    const manager = openHome();
    gps.getCurrentPositionAsync.mockResolvedValueOnce({
      coords: { ...sample.coords, accuracy }, timestamp: Date.now() - age,
    });
    await manager.methods.getCurrentLocation(1);
    manager.deactivate(1, "blur");
    manager.activate(2, vi.fn(), () => "/lightning");
    await manager.methods.getCurrentLocation(2);
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledTimes(2);
  });

  it("다른 탭을 경유하면 홈에서 받은 위치를 다시 쓰지 않는다", async () => {
    const manager = openHome();
    await manager.methods.getCurrentLocation(1);
    manager.deactivate(1, "blur");
    manager.activate(2, vi.fn(), () => "/board/main");
    manager.activate(3, vi.fn(), () => "/lightning");
    await manager.methods.getCurrentLocation(3);
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledTimes(2);
  });

  it("백그라운드 진입이나 세션 초기화로 화면이 닫히면 위치를 넘기지 않는다", async () => {
    const manager = openHome();
    await manager.methods.getCurrentLocation(1);
    manager.deactivate(1);
    manager.activate(2, vi.fn(), () => "/lightning");
    await manager.methods.getCurrentLocation(2);
    expect(gps.getCurrentPositionAsync).toHaveBeenCalledTimes(2);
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
