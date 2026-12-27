import { Header } from "@/shared";

import { LocationConsentSetting } from "@/features/location/consent/LocationConsentSetting";

export default function GpsSettingPage() {
  return (
    <div className="h-full w-full bg-grey-100">
      <div className="mx-auto flex h-full w-full max-w-[768px] flex-col bg-background">
        <Header title="위치 권한 설정" isBackBtn />
        <div className="flex flex-1 flex-col overflow-y-auto px-8 py-6">
          <p className="shrink-0 rounded-[10px] bg-grey-200 p-4 text-sm text-grey-600">
            위치정보를 사용하면 내 주변의 번개를 찾고 지도에서 현재 위치를 확인할 수 있어요.
          </p>
          <LocationConsentSetting />
        </div>
      </div>
    </div>
  );
}
