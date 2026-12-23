import { describe, expect, it, vi } from "vitest";

import { isProfileImageUrl } from "@pungdung/bridge-contract";
import { createImageSaver, imageSource } from "../../../../native/src/core/media/image-save";

const photo = "https://pungmul-s3-bucket.s3.ap-northeast-2.amazonaws.com/posts/image.jpg";
const allowed = { granted: true, canAskAgain: false };
const denied = { granted: false, canAskAgain: false };

function setup() {
  const remove = vi.fn();
  const library = {
    isActive: vi.fn((id: number) => id === 1),
    permission: vi.fn().mockResolvedValue(allowed),
    requestPermission: vi.fn().mockResolvedValue(allowed),
    download: vi.fn().mockResolvedValue({ uri: "file:///cache/photo.jpg", remove }),
    save: vi.fn().mockResolvedValue(undefined),
  };
  return { ...library, remove, saveImage: createImageSaver(library) };
}

describe("앱 이미지 저장", () => {
  it("호스트 교체 시 프로필과 저장, 공유가 동일한 HTTPS 이미지 호스트만 허용한다", () => {
    vi.stubEnv("EXPO_PUBLIC_IMAGE_HOSTNAME", "images.example.com");
    try {
      const url = "https://images.example.com/posts/a.jpg";
      expect(isProfileImageUrl(url)).toBe(true);
      expect(imageSource(url)).toBe(url);
      for (const blocked of [photo, "http://images.example.com/a.jpg", "https://images.example.com.evil.test/a.jpg"]) {
        expect(isProfileImageUrl(blocked)).toBe(false);
        expect(imageSource(blocked)).toBeNull();
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("이미 허용한 기기는 권한을 요청하지 않고 사진을 저장한 뒤 임시 파일을 지운다", async () => {
    const app = setup();
    expect(await app.saveImage(1, photo)).toBe("saved");
    expect(app.requestPermission).not.toHaveBeenCalled();
    expect(app.download).toHaveBeenCalledWith(photo);
    expect(app.save).toHaveBeenCalledWith("file:///cache/photo.jpg");
    expect(app.remove).toHaveBeenCalledOnce();
  });

  it("최초 요청의 거절과 다음 저장 시 설정으로 이동해야 하는 상태를 구분한다", async () => {
    const app = setup();
    app.permission.mockResolvedValueOnce({ granted: false, canAskAgain: true }).mockResolvedValueOnce(denied);
    app.requestPermission.mockResolvedValueOnce(denied);
    expect(await app.saveImage(1, photo)).toBe("denied");
    expect(await app.saveImage(1, photo)).toBe("blocked");
    expect(app.requestPermission).toHaveBeenCalledOnce();
    expect(app.download).not.toHaveBeenCalled();
    expect(await app.saveImage(1, photo)).toBe("saved");
  });

  it("권한을 허용한 직후 첫 저장을 이어가고 연속 탭으로 중복 저장하지 않는다", async () => {
    const app = setup();
    app.permission.mockResolvedValueOnce({ granted: false, canAskAgain: true });
    const first = app.saveImage(1, photo);
    expect(await app.saveImage(1, photo)).toBe("busy");
    expect(await first).toBe("saved");
    expect(app.save).toHaveBeenCalledOnce();
  });

  it("이전 화면의 요청은 차단하고 다운로드 중 계정을 바꾸면 임시 파일만 정리한다", async () => {
    const app = setup();
    expect(await app.saveImage(2, photo)).toBe("inactive");
    expect(app.permission).not.toHaveBeenCalled();
    app.isActive.mockReturnValueOnce(true).mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(await app.saveImage(1, photo)).toBe("inactive");
    expect(app.save).not.toHaveBeenCalled();
    expect(app.remove).toHaveBeenCalledOnce();
  });

  it("사진첩 쓰기에 실패해도 임시 파일을 지우고 다시 저장할 수 있다", async () => {
    const app = setup();
    app.save.mockRejectedValueOnce(new Error());
    expect(await app.saveImage(1, photo)).toBe("failed");
    expect(app.remove).toHaveBeenCalledOnce();
    expect(await app.saveImage(1, photo)).toBe("saved");
  });

  it("저장 완료 후 임시 파일 정리가 실패해도 중복 저장을 유도하지 않는다", async () => {
    const app = setup();
    app.remove.mockImplementationOnce(() => { throw new Error(); });
    expect(await app.saveImage(1, photo)).toBe("saved");
  });

  it.each(["file:///tmp/a.jpg", "https://other.example/a.jpg", "/api/private.jpg", "javascript:alert(1)", `blob:${photo}`])(
    "허용하지 않은 경로 %s는 권한 요청 전에 거부한다", async url => {
      const app = setup();
      expect(await app.saveImage(1, url)).toBe("failed");
      expect(app.permission).not.toHaveBeenCalled();
    },
  );
});
