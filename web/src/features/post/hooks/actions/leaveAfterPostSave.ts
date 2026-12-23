import { Alert } from "@/shared/store/alertStore";
import type { NativeNavigationResult } from "@/shared/lib/native-app-info";

export async function leaveAfterPostSave(
  navigate: () => Promise<NativeNavigationResult>,
  allowLeave?: () => () => void
) {
  const restore = allowLeave?.();
  const result = await Promise.resolve().then(navigate).catch(() => "failed");
  if (result === "done") return;
  restore?.();
  if (result !== "failed") return;

  Alert.confirm({
    title: "게시글을 저장했어요",
    message: "화면 이동을 확인하지 못했어요. 다시 이동할까요?",
    confirmText: "다시 이동",
    cancelText: "머무르기",
    onConfirm: () => void leaveAfterPostSave(navigate, allowLeave),
  });
}
