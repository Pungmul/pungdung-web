import { describe, expect, it, vi } from "vitest";

import { createStackBack } from "../../../../native/src/core/navigation/stack-back";

function setup() {
  const back = vi.fn(() => true);
  const active = vi.fn((activation: number) => activation === 2);
  const frames: Array<() => void> = [];
  const stack = createStackBack(active, back, callback => frames.push(callback));
  function flush() {
    const run = frames.shift();
    if (!run) throw new Error("대기 중인 프레임이 없습니다.");
    run();
  }
  return { stack, back, active, frames, flush };
}

describe("iOS 웹뷰의 연속 뒤로 가기", () => {
  it("닫히는 화면이 없으면 프레임을 기다리지 않고 즉시 뒤로 간다", () => {
    const { stack, back, frames } = setup();
    expect(stack.request(2)).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(0);
  });

  it("수정 화면이 닫히는 중에 상세의 X를 반복해서 눌러도 카드 정리가 끝나면 한 번만 돌아간다", async () => {
    const { stack, back, frames, flush } = setup();
    stack.start("editor");
    const first = stack.request(2);
    const duplicate = stack.request(2);
    expect(duplicate).toBe(first);
    stack.finish("detail");
    expect(frames).toHaveLength(0);
    stack.finish("editor");
    stack.finish("editor");
    expect(frames).toHaveLength(1);
    expect(back).not.toHaveBeenCalled();
    flush();
    expect(await first).toBe(true);
    expect(await duplicate).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("전환 종료 이벤트가 왔어도 카드를 정리하는 프레임에는 다음 요청을 보류한다", async () => {
    const { stack, back, flush } = setup();
    stack.start("editor");
    stack.finish("editor");
    const result = stack.request(2);
    expect(back).not.toHaveBeenCalled();
    flush();
    expect(await result).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("기다리는 중에 화면이 바뀌면 새 화면을 닫지 않는다", async () => {
    const { stack, back, active, flush } = setup();
    stack.start("editor");
    const result = stack.request(2);
    stack.finish("editor");
    active.mockReturnValue(false);
    flush();
    expect(await result).toBe(false);
    expect(back).not.toHaveBeenCalled();
  });

  it("여러 카드가 정리될 때 마지막 전환이 끝날 때까지 기다린다", async () => {
    const { stack, back, flush } = setup();
    stack.start("editor");
    const result = stack.request(2);
    stack.finish("editor");
    stack.start("other");
    flush();
    expect(back).not.toHaveBeenCalled();
    stack.finish("other");
    flush();
    expect(await result).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
  });
});
