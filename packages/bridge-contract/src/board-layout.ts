export const BOARD_LAYOUT_VERSION = 5;

// 웹이 실제 스켈레톤에서 측정한 배경 도형만 전달한다. 본문, HTML, URL은 포함하지 않는다.
export type SkeletonRect = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  color: string;
};

export type BoardLayout = {
  path: string;
  title: string;
  tabs: { id: string; label: string }[];
  template: number;
};

export type BoardLayouts = {
  width: number;
  dark: boolean;
  templates: SkeletonRect[][];
  boards: BoardLayout[];
};
