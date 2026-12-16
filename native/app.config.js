// 배포용 식별자는 서명한 앱과 웹의 도메인 연결 파일에서 같은 값을 사용한다.
module.exports = ({ config }) => ({
  ...config,
  ios: {
    ...config.ios,
    ...(process.env.IOS_BUNDLE_ID && { bundleIdentifier: process.env.IOS_BUNDLE_ID }),
  },
  android: {
    ...config.android,
    softwareKeyboardLayoutMode: "resize",
    ...(process.env.ANDROID_PACKAGE && { package: process.env.ANDROID_PACKAGE }),
  },
});
