import { clubListApi } from "@/features/club";
import {
  fetchNearLightning,
  type NearLightningType,
} from "@/features/lightning";
import { getMyPageInfo } from "@/features/my-page";

import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

import { fetchUserLocation } from "@/features/location/api/client";
import {
  isFiniteLatLng,
  resolveSchoolNameFromGroupName,
} from "@/features/location/lib";
import {
  getGeolocationUserMessage,
  hydrateResolvedLocation,
  resolveGpsPosition,
  syncResolvedLocationToServer,
} from "@/features/location/services";

function getThrownMessage(error: unknown): string {
  const geoMsg = getGeolocationUserMessage(error);
  if (geoMsg !== null) return geoMsg;

  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message: unknown }).message === "string"
  ) {
    return (error as { message: string }).message;
  }
  return "알 수 없는 에러";
}

async function syncHomeLocation() {
  const userLocation = await fetchUserLocation();
  const serverLocation = isFiniteLatLng(userLocation) ? userLocation : null;
  const gps = !serverLocation && getRuntimeEnvironment() === "webview"
    ? resolveGpsPosition()
    : undefined;
  if (gps && await gps) {
    await syncResolvedLocationToServer(null);
    return;
  }

  const member = await getMyPageInfo().catch(() => null);
  const clubList = await clubListApi().catch(() => []);
  const hasGps = await hydrateResolvedLocation(
    resolveSchoolNameFromGroupName(member?.groupName, clubList),
    serverLocation,
    gps
  );
  if (hasGps) await syncResolvedLocationToServer(serverLocation);
}

export async function loadNearLightning(): Promise<NearLightningType[]> {
  try {
    await syncHomeLocation();

    const { lightningMeetingList } = await fetchNearLightning();
    return lightningMeetingList;
  } catch (error) {
    console.error("프록시 처리 중 에러:", error);
    throw new Error(getThrownMessage(error));
  }
}
