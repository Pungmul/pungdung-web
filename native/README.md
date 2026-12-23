# 풍덩 Expo 앱

Expo Router가 탭과 상세 스택을 관리한다. 홈의 첫 요청은 `/login`이며 유효한 로그인 세션은 웹에서 `/home`으로 이동한다. 탭 전환은 뒤로 가기 이력에 넣지 않고 채팅방은 채팅 목록 위에 연다.

## 로컬 확인

1. 저장소 루트에서 `pnpm build:web`으로 웹과 Worker를 빌드하고 `pnpm start:web`으로 실행한다.
2. 설치된 개발 빌드에서 `pnpm --filter @pungdung/native start`로 시작한 Metro에 연결한다.
3. 로그인 화면의 탭 숨김, 로그인 후 탭 전환, 채팅 목록에서 방 진입, 백그라운드 복귀, 방 닫기를 확인한다.

개발 빌드의 기본 주소는 `http://localhost:3000`, 운영 빌드는 `https://app.pungdung.kr`이다. `EXPO_PUBLIC_WEB_URL`로 바꿀 수 있다. Android 에뮬레이터는 `http://10.0.2.2:3000`, 실기기는 접근 가능한 개발 주소를 사용하고 해당 출처의 소켓 연결 허용 여부도 확인한다.

iOS Debug 빌드는 로컬 HTTP 페이지에서 카카오맵을 표시하기 위해 [Expo 설정 플러그인](plugins/withKakaoMapDebugHttp.js)으로 지도 리소스에만 HTTP 예외를 추가한다. Release는 원본 `Info.plist`를 사용한다. 예외 목록을 변경한 뒤에는 iOS prebuild와 앱 재빌드가 필요하다.

## 웹과 앱의 역할

- 앱은 User-Agent에 `PungdungApp`을 붙인다. 웹은 앱에서 서비스 워커, 웹 FCM, 설치 안내를 시작하지 않는다. 네이티브 푸시와 SQLite는 후속 작업이다.
- 웹이 로그인과 쿠키를 관리한다. 앱은 브리지 버전 2부터 활성 웹뷰의 세션 상태만 메모리에 보관한다. 현재 회원 API가 반환하는 `username`은 계정 전환 판별에만 쓴다. 세션 사본에 인증 토큰은 포함하지 않는다.
- 화면을 여는 링크는 `WebViewLink`, 명령형 이동은 `useScreenRouter`를 사용한다. 앱에서는 브리지로 push, replace, back을 요청한다. 미지원 앱은 Next 라우터로 처리한다.
- 화면 복귀 시 세션 상태를 다시 확인한다. 다른 계정으로 바뀌거나 로그아웃이 확인되면 이전 웹뷰를 폐기한다. 네트워크 오류로 확인이 불가능하면 상태를 미확인으로 둔다.
- 앱 링크는 `pungdung://`와 `https://app.pungdung.kr` 경로를 처리한다. HTTPS 연결은 앱 서명과 도메인의 AASA, assetlinks 설정 및 기기 검증이 필요하다.

## 위치 기능

`expo-location`이 포함된 개발 빌드에서만 `capabilities.location`을 지원한다. 네이티브 모듈이나 권한 문구가 변경되면 개발 빌드를 다시 설치한다. 앱 사용 중 권한만 요청하며 화면을 떠나면 구독을 해제한다.

## 앱 링크와 버전 정책

기존 앱 식별자와 서명 정보를 사용한다. 운영 설정을 소스에 넣지 않는다. Expo prebuild 전에 앱 프로젝트와 웹 서버에 같은 식별자를 지정한다.

| 설정 위치 | 환경 변수 | 값 |
| --- | --- | --- |
| 앱, 웹 | IOS_BUNDLE_ID, ANDROID_PACKAGE | 각각 iOS 번들 식별자, Android 패키지 이름 |
| 웹 | IOS_APP_ID_PREFIX | 서명한 앱의 10자리 App ID 접두어 |
| 웹 | ANDROID_SHA256_CERT_FINGERPRINTS | 서명 인증서 SHA-256 지문. 바이트는 콜론으로, 여러 인증서는 쉼표로 구분 |
| 웹 | IOS_APP_STORE_ID | App Store의 숫자 ID |
| 웹 | IOS_MIN_VERSION, ANDROID_MIN_VERSION | 계속 사용 가능한 최소 버전. 생략하면 강제하지 않음 |
| 웹 | IOS_LATEST_VERSION, ANDROID_LATEST_VERSION | 권장 버전. 생략하면 최소 버전만 사용 |

버전은 1.2.3처럼 정수 세 개로 지정한다. 스토어에서 실제로 설치할 수 있는 버전인지 먼저 확인한다. 정책을 내릴 때는 해당 플랫폼의 최소, 권장 버전을 모두 제거하고 웹 서버 설정을 반영한다. 최초 조회 실패 시 앱은 계속 동작하고, 이미 표시한 강제 안내는 유효한 정책을 다시 받을 때까지 유지한다. 이 안내는 클라이언트 UX이며 서버의 API 호환성 검사와 별개다.

- `/api/native/version?platform=ios`와 `?platform=android`가 정책 설정 시 200, 미설정 시 204를 반환하는지 확인한다.
- `/.well-known/apple-app-site-association`과 `/.well-known/assetlinks.json`은 서명 값이 없으면 404다. 배포 후 app.pungdung.kr에서 인증이나 리다이렉트 없이 JSON으로 응답하는지 확인한다.
- iOS와 Android에서 앱을 새로 설치한 뒤 메시지 앱의 게시글, 채팅방 링크를 연다. 앱을 종료한 경우와 열어 둔 경우에 목적지가 한 번만 열리고 뒤로 가기가 각각 홈, 채팅 목록으로 돌아가는지 확인한다.
- 앱 버전과 브리지 버전은 별도로 판별한다. 새 네이티브 모듈을 포함한 앱을 빌드해야 파일 공유, 네트워크 감지와 햅틱을 검증할 수 있다.

[Expo iOS 연결](https://docs.expo.dev/linking/ios-universal-links/)과 [Expo Android 연결](https://docs.expo.dev/linking/android-app-links/)에 따라 서명과 도메인을 확인한다.
