import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/promotion/server", async () => ({
  ...await import("@/features/promotion/api/server/load-promotion-preview"),
  ...await import("@/features/promotion/lib/promotion-poster-file"),
}));

import { GET } from "./route";

const request = new Request("https://example.com/api/promotions/detail/key/image");
const params = Promise.resolve({ publicId: "key" });
const fetchMock = vi.fn();

function detail(imageUrl?: string) {
  return Response.json({
    code: "OK",
    isSuccess: true,
    message: "",
    response: {
      title: "정기공연",
      performanceImageInfoList: imageUrl ? [{ id: 1, imageUrl }] : [],
    },
  });
}

describe("공연 공유 이미지", () => {
  beforeEach(() => {
    vi.stubEnv("BASE_URL", "https://api.example.com");
    vi.stubEnv("IMAGE_HOSTNAME", "images.example.com");
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    fetchMock.mockReset();
  });

  it("포스터 전체를 상하 12px 여백과 문구 간격 18px로 배치한다", async () => {
    const poster = await sharp({
      create: { width: 110, height: 156, channels: 3, background: "red" },
    }).png().toBuffer();
    fetchMock
      .mockResolvedValueOnce(detail("https://images.example.com/poster.png"))
      .mockResolvedValueOnce(new Response(new Uint8Array(poster)));

    const response = await GET(request, { params });
    expect(response.headers.get("Content-Type")).toBe("image/png");
    const image = sharp(await response.arrayBuffer());
    expect(await image.metadata()).toMatchObject({ width: 686, height: 360 });
    const pixels = await image.removeAlpha().raw().toBuffer();
    const rgb = (x: number, y: number) => {
      const start = (y * 686 + x) * 3;
      return [...pixels.subarray(start, start + 3)];
    };
    const isBlankColumn = (x: number) =>
      Array.from({ length: 360 }, (_, y) => rgb(x, y)[0]).every((r) => r === 247);
    expect(isBlankColumn(358)).toBe(false);
    for (let x = 359; x < 395; x++) expect(isBlankColumn(x)).toBe(true);
    expect(rgb(395, 100)).toEqual([255, 0, 0]);
    expect(rgb(614, 100)).toEqual([255, 0, 0]);
    expect(rgb(615, 100)).toEqual([247, 247, 248]);
    expect(rgb(510, 23)).toEqual([247, 247, 248]);
    expect(rgb(510, 24)).toEqual([255, 0, 0]);
    expect(rgb(510, 335)).toEqual([255, 0, 0]);
    expect(rgb(510, 336)).toEqual([247, 247, 248]);
  });

  it.each([null, "invalid", "10"])(
    "본문이 한도를 넘으면 남은 다운로드를 취소한다 (Content-Length: %s)",
    async (length) => {
      const cancel = vi.fn();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(5 * 1024 * 1024));
          controller.enqueue(new Uint8Array(1));
        },
        cancel,
      });
      const headers = new Headers();
      if (length) headers.set("Content-Length", length);
      fetchMock
        .mockResolvedValueOnce(detail("https://images.example.com/poster.png"))
        .mockResolvedValueOnce(new Response(stream, { headers }));

      const response = await GET(request, { params });
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
  );

  it("이미지 호스트가 없으면 외부 포스터를 요청하지 않는다", async () => {
    vi.stubEnv("IMAGE_HOSTNAME", undefined);
    fetchMock.mockResolvedValueOnce(detail("https://undefined/poster.png"));
    await GET(request, { params });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    undefined,
    "https://example.com/other.png",
    "http://images.example.com/poster.png",
    "https://images.example.com:8443/poster.png",
  ])(
    "포스터가 없거나 허용하지 않은 주소면 문구만 표시한다 (%s)",
    async (url) => {
      fetchMock.mockResolvedValueOnce(detail(url));
      const response = await GET(request, { params });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const image = sharp(await response.arrayBuffer());
      expect((await image.stats()).channels[0]?.min).toBeLessThan(100);
    }
  );
});
