import { Platform } from "react-native";

export async function getImageSavePermission() {
  // Expo SDK 58의 Android 저장 구현은 API 30부터 MediaStore에 직접 추가한다.
  if (Platform.OS === "android" && Platform.Version >= 30) {
    return { granted: true, canAskAgain: false };
  }
  const library = await import("expo-media-library");
  return library.getPermissionsAsync(true, []);
}

export async function requestImageSavePermission() {
  const library = await import("expo-media-library");
  return library.requestPermissionsAsync(true, []);
}
