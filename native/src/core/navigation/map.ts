import { Linking } from "react-native";
import { applicationId } from "expo-application";
import type { MapDestination } from "@pungdung/bridge-contract";

import { session } from "../session";
import { mapUrls } from "./map-urls";

export async function openMap(activation: number, destination: MapDestination) {
  if (!session.isActive(activation)) return;
  const urls = mapUrls(destination, applicationId ?? "app.pungdung.kr");
  try {
    await Linking.openURL(urls.app);
  } catch {
    if (session.isActive(activation)) await Linking.openURL(urls.web);
  }
}
