import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { usePreventRemove } from "expo-router";

export function useScreenLeaveGuard(modalOpen: boolean, closeModal: () => void) {
  const [dirty, setDirty] = useState(false);
  const disable = usePreventRemove(dirty || modalOpen, ({ repeat }) => {
    if (modalOpen) {
      closeModal();
      return;
    }
    Alert.alert("확인", "이 화면을 벗어나면 저장하지 않은 내용이 사라져요.", [
      { text: "머무르기", style: "cancel" },
      {
        text: "나가기",
        style: "destructive",
        onPress() {
          setDirty(false);
          repeat();
        },
      },
    ]);
  });

  return useCallback((enabled: boolean) => {
    setDirty(enabled);
    if (!enabled && !modalOpen) disable();
  }, [disable, modalOpen]);
}
