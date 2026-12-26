import { clubListApi } from "@/features/club";
import { fetchLightningData, type NearLightningType } from "@/features/lightning";
import { getMyPageInfo } from "@/features/my-page";

import { resolveSchoolNameFromGroupName } from "@/features/location/lib";
import { hydrateResolvedLocation, resolveGpsPosition } from "@/features/location/services";
import { locationStore } from "@/features/location/store/locationStore";
import type { LocationType } from "@/features/location/types";

function distanceInMeters(left: LocationType, right: LocationType) {
  const rad = Math.PI / 180;
  const lat = (right.latitude - left.latitude) * rad;
  const lng = (right.longitude - left.longitude) * rad;
  const a = Math.sin(lat / 2) ** 2 +
    Math.cos(left.latitude * rad) * Math.cos(right.latitude * rad) * Math.sin(lng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, a)));
}

async function resolveHomeLocation() {
  if (await resolveGpsPosition()) return;
  const [member, clubs] = await Promise.all([
    getMyPageInfo().catch(() => null),
    clubListApi().catch(() => []),
  ]);
  await hydrateResolvedLocation(resolveSchoolNameFromGroupName(member?.groupName, clubs), false);
}

// 서버의 주변 조회는 참가자에게 노출될 수 있는 계정 좌표가 필요하다.
export async function loadNearLightning(): Promise<NearLightningType[]> {
  const [lists] = await Promise.all([fetchLightningData(), resolveHomeLocation()]);
  const { currentLocation } = locationStore.getState();
  if (!currentLocation) return [];
  const meetings = [...lists.normalLightningMeetings, ...lists.schoolLightningMeetings];
  return Array.from(new Map(meetings.map((meeting) => [meeting.id, meeting])).values())
    .filter(({ status }) => status === "READY" || status === "OPEN")
    .map((lightningMeeting) => ({
      lightningMeeting,
      distanceInMeters: distanceInMeters(currentLocation, lightningMeeting),
      organizerName: lightningMeeting.participantProfiles.find(({ userId }) => userId === lightningMeeting.organizerId)?.name ?? "",
    }))
    .sort((a, b) => a.distanceInMeters - b.distanceInMeters)
    .slice(0, 3);
}
