import { Workbook } from "exceljs";
import { assert, expect, it, vi } from "vitest";

import { exportNativeWorkbook } from "@/shared/lib/native-workbook";

import { calculateStatistics } from "./calculate-statistics";
import { exportToExcel } from "./export-to-excel";
import type { PromotionPublishedQuestion } from "../types";

vi.mock("@/shared/lib/native-workbook", () => ({
  exportNativeWorkbook: vi.fn().mockResolvedValue(true),
}));

it("신청 답변과 통계를 한글이 유지되는 엑셀 파일로 전달한다", async () => {
  const questions: PromotionPublishedQuestion[] = [{
    id: 1,
    questionType: "TEXT",
    label: "희망 악기",
    required: true,
    orderNo: 1,
    settingsJson: "{}",
    options: [],
  }];
  const responses = [{
    responseId: 1,
    formId: 1,
    submitterUsername: "guest@example.com",
    submitterNickname: "풍덩",
    submittedAt: "2026-01-01T00:00:00Z",
    answerList: [{ questionId: 1, answerText: "장구", selectedOptions: [] }],
  }];

  await exportToExcel(responses, calculateStatistics(responses, questions), {
    title: "공연",
    questions,
  });

  const call = vi.mocked(exportNativeWorkbook).mock.calls[0];
  assert.isDefined(call);
  const [file, name] = call;
  expect(name).toMatch(/^공연_통계_.*\.xlsx$/);
  const workbook = new Workbook();
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new Error("엑셀 파일을 읽지 못했습니다."));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
  await workbook.xlsx.load(bytes);

  const [answers, statistics] = workbook.worksheets;
  assert.isDefined(answers);
  assert.isDefined(statistics);
  expect(answers.name).toBe("신청자별 답변");
  expect(answers.getCell("B2").value).toBe("풍덩");
  expect(answers.getCell("D2").value).toBe("장구");
  expect(statistics.name).toBe("통계");
  expect(statistics.getCell("A3").value).toBe("장구");
});
