import { cookies, headers } from "next/headers";

import { Suspense } from "@suspensive/react";

import { hasValidAccessToken } from "@/features/auth";
import { ChatNotificationSocket } from "@/features/chat";
import {
  FCMClient,
  NotificationContainer,
  NotificationToast,
} from "@/features/notification";

import {
  HeaderProgressBar,
  OfflineNotice,
  PWAInstallPrompt,
  Tabs,
  ToastHost,
} from "@/shared/components";
import ReactQueryProviders from "@/shared/lib/useReactQuery";
import { isWebViewUserAgent } from "@/shared/lib/view/isWebViewUserAgent";

import { AuthenticatedSocketProvider } from "./_AuthenticatedSocketProvider";

import { decodeAccessTokenUsername } from "@/features/auth/lib";
import { LocationConsentHost } from "@/features/location/consent/LocationConsent";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const inApp = isWebViewUserAgent((await headers()).get("user-agent") ?? "");
  const cookieStore = await cookies();
  const hasAccessToken = hasValidAccessToken(
    cookieStore.get("accessToken")?.value,
  );

  const locationAccount = decodeAccessTokenUsername(
    hasAccessToken ? cookieStore.get("accessToken")?.value : cookieStore.get("refreshToken")?.value,
  );

  const shell = (
    <div id="main-contents" className="relative flex">
      {hasAccessToken && (
        <>
          {!inApp && <FCMClient />}
          <NotificationContainer />
          <ChatNotificationSocket />
          <NotificationToast />
        </>
      )}
      {!inApp && (
        <Suspense clientOnly fallback={null}>
          <HeaderProgressBar />
        </Suspense>
      )}
      <Suspense clientOnly fallback={null}>
        <OfflineNotice />
      </Suspense>
      <div
        id="main-shell"
        className="relative flex-grow flex flex-col-reverse max-w-[100dvw] md:flex-row z-0 h-auto min-h-app"
      >
        <Tabs isAuthenticated={hasAccessToken} />
        {children}
        <ToastHost />
      </div>
    </div>
  );

  return (
    <ReactQueryProviders>
      <LocationConsentHost username={locationAccount} />
      {!inApp && <PWAInstallPrompt />}
      {hasAccessToken ? (
        <AuthenticatedSocketProvider>{shell}</AuthenticatedSocketProvider>
      ) : (
        shell
      )}
    </ReactQueryProviders>
  );
}
