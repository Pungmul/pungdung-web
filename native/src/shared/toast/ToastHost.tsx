import type { ToastItem } from "@pungdung/bridge-contract";
import { darkThemeColors, lightThemeColors } from "@pungdung/design-tokens";
import { useTheme } from "expo-router";
import { useEffect, useSyncExternalStore } from "react";
import {
  AccessibilityInfo, Animated, KeyboardAvoidingView, Platform, Pressable,
  StyleSheet, Text, useAnimatedValue, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";

import { nativeToasts } from "./toast-store";

const labels = { success: "성공", error: "오류", warning: "경고", info: "안내" };
const symbols = {
  success: "M7 12l3 3 7-7",
  error: "M12 7v6m0 4h.01",
  warning: "M12 10v4m0 3h.01",
  info: "M12 7h.01M11 11h1v6h1",
};

function ToastCard({ toast }: { toast: ToastItem }) {
  const colors = useTheme().dark ? darkThemeColors : lightThemeColors;
  const tint = { success: colors.green, error: colors.warning, warning: colors.secondary, info: colors.correct };
  const offset = useAnimatedValue(12);
  const announcement = labels[toast.type] + ", " + toast.message;
  useEffect(() => {
    const enter = Animated.spring(offset, {
      toValue: 0, stiffness: 420, damping: 32, mass: 0.8, useNativeDriver: true,
    });
    enter.start();
    AccessibilityInfo.announceForAccessibility(announcement);
    return () => enter.stop();
  }, [offset, announcement]);

  return (
    <Animated.View style={[styles.card, { backgroundColor: colors.toastBgBase, transform: [{ translateY: offset }] }]}>
      <View style={styles.icon} accessible={false}>
        <Svg width={20} height={20} viewBox="0 0 24 24" fill={tint[toast.type]}>
          {toast.type === "warning" ? <Path d="M12 2L23 21H1Z" /> : <Circle cx={12} cy={12} r={11} />}
          <Path d={symbols[toast.type]} fill="none" stroke={colors.toastBgBase} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      </View>
      <Text accessibilityLabel={announcement} style={[styles.message, { color: colors.toastText }]}>
        {toast.message}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="토스트 닫기"
        onPress={() => nativeToasts.hide(toast.id)}
        style={styles.close}
      >
        <Svg width={16} height={16} viewBox="0 0 16 16">
          <Path d="M3 3l10 10M3 13L13 3" stroke={colors.toastText} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      </Pressable>
    </Animated.View>
  );
}

export function ToastHost() {
  const items = useSyncExternalStore(nativeToasts.subscribe, nativeToasts.getSnapshot);
  const { bottom } = useSafeAreaInsets();
  if (!items.length) return null;

  return (
    <KeyboardAvoidingView
      pointerEvents="box-none"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={StyleSheet.absoluteFill}
    >
      <View pointerEvents="box-none" style={[styles.stack, { marginBottom: bottom + 64 }]}>
        {items.map(toast => <ToastCard key={toast.id} toast={toast} />)}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  stack: { flex: 1, flexDirection: "column-reverse", alignItems: "center", gap: 8, paddingHorizontal: 16 },
  card: {
    width: "100%", maxWidth: 320, flexDirection: "row", gap: 12,
    paddingVertical: 12, paddingLeft: 16, paddingRight: 40, borderRadius: 8,
    boxShadow: "0px 4px 12px rgba(0,0,0,0.15)",
  },
  icon: { marginTop: 2 },
  message: { flex: 1, fontSize: 14, fontWeight: "500", lineHeight: 23 },
  close: { position: "absolute", top: 2, right: 2, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
