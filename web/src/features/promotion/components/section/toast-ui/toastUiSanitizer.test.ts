import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";

const webRequire = createRequire(import.meta.url);
const reactEditorRequire = createRequire(webRequire.resolve("@toast-ui/react-editor"));
const editor = reactEditorRequire.resolve("@toast-ui/editor");
const dist = dirname(editor);

// 잠금 파일의 버전만 올려도 Toast UI 배포본에는 구버전이 남을 수 있다.
it.each([
  ["Editor ESM", join(dist, "esm/index.js")],
  ["Viewer ESM", join(dist, "esm/indexViewer.js")],
  ["Editor CommonJS", editor],
  ["Viewer CommonJS", reactEditorRequire.resolve("@toast-ui/editor/viewer")],
])("%s는 내장 정제기 대신 외부 DOMPurify를 사용한다", (_, entry) => {
  const source = readFileSync(entry, "utf8");
  expect(source).toMatch(/(?:from |require\()["']dompurify["']/);
  expect(source).not.toContain("DOMPurify 2.3.3");
});
