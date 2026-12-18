import { requireOptionalNativeModule } from "expo";

import { createLocationManager } from "./location-manager";

export const supportsLocation = !!requireOptionalNativeModule("ExpoLocation");

export const locationManager = createLocationManager(() => import("expo-location"));
