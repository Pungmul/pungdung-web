import { withSentryConfig } from "@sentry/nextjs/config";

import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots.js";

const imageHostname = process.env.IMAGE_HOSTNAME;
if (!imageHostname || !/^[a-z0-9.-]+$/.test(imageHostname)) {
  throw new Error("IMAGE_HOSTNAME에 프로토콜과 경로를 제외한 이미지 호스트명을 설정해 주세요.");
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { EXPO_PUBLIC_IMAGE_HOSTNAME: imageHostname },
  // 카카오톡 링크 수집기도 최초 HTML head에서 공유 정보를 읽을 수 있게 한다.
  htmlLimitedBots: new RegExp(`${HTML_LIMITED_BOT_UA_RE.source}|kakaotalk-scrap|kakaobot`, "i"),
  transpilePackages: [
    "@pungdung/bridge-contract",
    "@pungdung/worker-socket-bridge",
    "@pungdung/design-tokens",
  ],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: imageHostname,
      },
    ],
    minimumCacheTTL: 60 * 60 * 1000,
  },
  experimental: {
    scrollRestoration: true,
  },
  async headers() {
    return [
      {
        source: "/pungdung-sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/socket-worker.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/dedicated-worker.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true,
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN,
  },
  widenClientFileUpload: true,
  webpack: {
    treeshake: { removeDebugLogging: true },
    automaticVercelMonitors: false,
  },
});
