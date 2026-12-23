import { expect, it } from "vitest";

import { shareLink, workbookName } from "../../../../native/src/core/media/share-target";
import { mapUrls } from "../../../../native/src/core/navigation/map-urls";

it("앱 초대 링크는 기기 개발 주소를 노출하지 않고 초대 코드를 보존한다", () => {
  expect(shareLink("/invite?inviteCode=a%2Bb")).toBe("https://app.pungdung.kr/invite?inviteCode=a%2Bb");
  expect(() => shareLink("//other.example/private")).toThrow();
  expect(() => shareLink("/api/me")).toThrow();
  expect(() => shareLink("/kakao/callback?token=test")).toThrow();
});

it("엑셀 파일명에서 경로를 제거하고 다른 형식은 거절한다", () => {
  expect(workbookName("../축제.xlsx", "UEsDBAAA")).toBe("___축제.xlsx");
  expect(() => workbookName("글.xlsx", "YWJj")).toThrow();
});

it("지도 제목은 인코딩하고 유효한 좌표와 지정한 지도 앱만 연다", () => {
  const place = { title: "공연&lat=0", latitude: 37, longitude: 127, provider: "naver" } as const;
  const url = mapUrls(place, "local.app");
  expect(new URL(url.app).searchParams.getAll("lat")).toEqual(["37"]);
  expect(new URL(url.web).hostname).toBe("map.naver.com");
  expect(mapUrls({ ...place, provider: "kakao" }, "app").app).toBe("kakaomap://look?p=37,127");
  expect(() => mapUrls({ ...place, latitude: 91 }, "app")).toThrow();
});
