import { getGeolocationUserMessage, locationStore } from "@/features/location";

import { Alert } from "@/shared/store/alertStore";

import { requestLocationConsent } from "@/features/location/consent/consent";

export async function moveToMyLocation(panToCurrent: () => void) {
  if (!(await requestLocationConsent())) return;
  const activation = window.__pungdungActivation;
  if (activation === undefined && locationStore.getState().locationSource === "gps") return panToCurrent();
  if (activation === 0) return;

  const { locationSource, requestGpsPosition } = locationStore.getState();
  try {
    await requestGpsPosition(locationSource !== "gps");
  } catch (error) {
    if (activation !== window.__pungdungActivation) return;
    Alert.alert({
      title: "현재 위치를 확인할 수 없어요",
      message: getGeolocationUserMessage(error) ?? "잠시 후 다시 시도해 주세요.",
    });
    return;
  }
  // 첫 GPS 마커는 지도가 생성하면서 중앙으로 이동한다.
  if (activation === window.__pungdungActivation && locationSource === "gps") panToCurrent();
}
