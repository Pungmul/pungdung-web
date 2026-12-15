const fs = require("node:fs/promises");
const path = require("node:path");
const plist = require("@expo/plist").default;
const { IOSConfig, withFinalizedMod, withXcodeProject } = require("expo/config-plugins");

const debugPlist = "Debug/Info.plist";

module.exports = function withKakaoMapDebugHttp(config) {
  config = withXcodeProject(config, (mod) => {
    const debug = IOSConfig.Target.getXCBuildConfigurationFromPbxproj(mod.modResults, {
      targetName: mod.modRequest.projectName,
      buildConfiguration: "Debug",
    });
    debug.buildSettings.INFOPLIST_FILE = debugPlist;
    return mod;
  });

  // Expo와 다른 플러그인이 원본 Info.plist를 완성한 후 Debug용 사본을 만든다.
  return withFinalizedMod(config, ["ios", async (mod) => {
    const { platformProjectRoot, projectName } = mod.modRequest;
    const source = path.join(platformProjectRoot, projectName, "Info.plist");
    const info = plist.parse(await fs.readFile(source, "utf8"));
    const ats = (info.NSAppTransportSecurity ??= {});
    ats.NSExceptionDomains = {
      ...ats.NSExceptionDomains,
      "dapi.kakao.com": { NSExceptionAllowsInsecureHTTPLoads: true },
      "t1.kakaocdn.net": { NSExceptionAllowsInsecureHTTPLoads: true },
      "mts.kakaocdn.net": { NSExceptionAllowsInsecureHTTPLoads: true },
    };
    await fs.mkdir(path.join(platformProjectRoot, "Debug"), { recursive: true });
    await fs.writeFile(path.join(platformProjectRoot, debugPlist), plist.build(info));
    return mod;
  }]);
};
