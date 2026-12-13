import { useLocalSearchParams } from "expo-router";

import { WebScreen } from "../components/WebScreen";

export default function Screen() {
  const { target } = useLocalSearchParams<{ target?: string }>();
  return <WebScreen target={typeof target === "string" ? target : "/home"} />;
}
