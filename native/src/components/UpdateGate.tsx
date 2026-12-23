import { nativeApplicationVersion } from "expo-application";
import { useTheme } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Button, Linking, Modal, Platform, Text, View } from "react-native";

import { WEB_BASE_URL } from "../core/navigation/web-target";
import { checkUpdate, type Update } from "../core/update-policy";

async function fetchPolicy(controller: AbortController, installed: string) {
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const url = new URL("/api/native/version", WEB_BASE_URL);
    url.searchParams.set("platform", Platform.OS);
    const response = await fetch(url.href, { credentials: "omit", signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error();
    return response.status === 204 ? null : checkUpdate(Platform.OS, installed, await response.json());
  } finally {
    clearTimeout(timeout);
  }
}

export function UpdateGate() {
  const { colors } = useTheme();
  const [update, setUpdate] = useState<Update | null>(null);
  const [error, setError] = useState("");
  const skipped = useRef<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  const check = useCallback(() => {
    if (!nativeApplicationVersion || (Platform.OS !== "ios" && Platform.OS !== "android")) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    void fetchPolicy(controller, nativeApplicationVersion).then(next => {
      if (pending.current !== controller) return;
      setError("");
      setUpdate(next?.required || next?.latest !== skipped.current ? next : null);
    }).catch(() => {
      if (pending.current === controller) setError("버전을 확인하지 못했어요. 연결을 확인해 주세요.");
    });
  }, []);

  useEffect(() => {
    void check();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void check();
    });
    return () => {
      subscription.remove();
      pending.current?.abort();
      pending.current = null;
    };
  }, [check]);

  if (!update) return null;
  function dismiss() {
    if (!update || update.required) return;
    skipped.current = update.latest;
    setUpdate(null);
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={dismiss}>
      <View style={{ flex: 1, justifyContent: "center", padding: 28, backgroundColor: "rgba(0,0,0,0.5)" }}>
        <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 22, gap: 14 }}>
          <Text accessibilityRole="header" style={{ fontWeight: "bold", fontSize: 18, color: colors.text }}>
            {update.required ? "계속하려면 풍덩을 업데이트해 주세요" : "풍덩 새 버전이 나왔어요"}
          </Text>
          <Text style={{ color: colors.text }}>{error || "최신 버전 " + update.latest}</Text>
          <Button title="업데이트" onPress={() => {
            void Linking.openURL(update.store).catch(() => setError("스토어를 열지 못했어요. 다시 시도해 주세요."));
          }} />
          {update.required
            ? <Button title="버전 다시 확인" onPress={() => void check()} />
            : <Button title="나중에" onPress={dismiss} />}
        </View>
      </View>
    </Modal>
  );
}
