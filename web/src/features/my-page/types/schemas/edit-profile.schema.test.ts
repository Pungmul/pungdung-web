import { describe, expect, it } from "vitest";

import { createEditProfileSchema } from "./edit-profile.schema";

describe("프로필 수정 입력 검증", () => {
  it("소속패 목록을 불러오기 전에는 이미지 하나만 수정할 수 있다", () => {
    const values = { profileImage: "/profile.png" };
    expect(createEditProfileSchema([]).parse(values)).toEqual(values);
  });

  it("목록을 불러온 뒤에는 미선택과 소속 없음, 실제 소속을 구분한다", () => {
    const schema = createEditProfileSchema([7]);
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ club: null }).success).toBe(true);
    expect(schema.safeParse({ club: 7 }).success).toBe(true);
    expect(schema.safeParse({ club: 8 }).success).toBe(false);
  });

  it("입력한 이름과 패명의 한글 형식을 검증한다", () => {
    const schema = createEditProfileSchema([7]);
    expect(schema.safeParse({ club: 7, name: "abc" }).success).toBe(false);
    expect(schema.safeParse({ club: 7, nickname: "abc" }).success).toBe(false);
    expect(schema.safeParse({ club: 7, nickname: "풍덩" }).success).toBe(true);
  });
});
