import { getGeolocationUserMessage, locationStore } from "@/features/location";

import { Alert } from "@/shared/store/alertStore";

export async function moveToMyLocation(panToCurrent: () => void) {
  const activation = window.__pungdungActivation;
  if (activation === undefined) return panToCurrent();
  if (!activation) return;

  const { locationSource, requestGpsPosition } = locationStore.getState();
  try {
    await requestGpsPosition(false);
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
