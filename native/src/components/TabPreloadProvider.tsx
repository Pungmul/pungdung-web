import { requireOptionalNativeModule } from "expo";
import { SplashScreen, usePathname, useTheme } from "expo-router";
import { type PropsWithChildren, useCallback, useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { TabPreloadContext, useTabPreload } from "../core/navigation/tab-preload";
import { useSplashDismissal } from "../core/navigation/useSplashDismissal";

const hasNativeSplash = !!requireOptionalNativeModule("ExpoSplashScreen");

void SplashScreen.preventAutoHideAsync();

export function TabPreloadProvider({ children }: PropsWithChildren) {
  const preload = useTabPreload();
  const [starting, setStarting] = useState(true);
  const dismiss = useCallback(() => {
    SplashScreen.hide();
    setStarting(false);
  }, []);

  return (
    <TabPreloadContext.Provider value={preload}>
      {children}
      {starting && <StartupSplash ready={preload.ready} dismiss={dismiss} />}
    </TabPreloadContext.Provider>
  );
}

function StartupSplash({ ready, dismiss }: { ready: boolean; dismiss: () => void }) {
  const pathname = usePathname();
  const { colors } = useTheme();

  useSplashDismissal(ready, pathname, dismiss);

  // 스플래시 모듈이 없는 기존 개발 빌드에서도 같은 로고를 표시한다.
  if (hasNativeSplash) return null;
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, {
      backgroundColor: colors.background, alignItems: "center", justifyContent: "center",
    }]}>
      <Image accessibilityLabel="풍덩 시작 중" source={require("../../assets/splash.png")} style={{ width: 144, height: 144 }} />
    </View>
  );
}
