import { useFonts } from "expo-font";

import { TabWebScreen } from "../../../core/webview/screen/TabWebScreen";

export default function Board() {
  useFonts({
    BoardNeo400: require("../../../../assets/fonts/BoardNeo400.ttf"),
    BoardNeo600: require("../../../../assets/fonts/BoardNeo600.ttf"),
  });

  return <TabWebScreen defaultTarget="/board/main" />;
}
