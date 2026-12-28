# BETTERVISION MOBILE — 0.1

기준: 2026.12.29 / OS 검증 커밋 5d8bdc83a98497d9aa11b7ee88c13383d4d944ec / 공통기준 v3.

## 구조 및 구현 기준

- 앱 두 개, 공통 코드 한 벌. 소비자 com.bettervision.customer, 매장 com.bettervision.pro. 본사 별도 앱 없음.
- 첫 구현은 Expo + React Native WebView 하이브리드. 화면/업무 흐름은 동일 OS의 모바일 전용 화면과 기존 웹 모듈을 재사용한다. 앱 내부 탐색/뒤로/홈은 네이티브 컨테이너. 별도 DB, 검안 알고리즘, POS 없음.
- 기본 빌드는 오프라인 가상 데이터만 사용한다. 서버 대체 제품이 아닌 시연 도구. 두 앱의 오프라인 저장소는 서로 동기화되지 않는다.
- 파일럿 빌드는 격리 OS origin만 지정. 기존 production URL은 빌드 설정에서 거부. 서버 AUTH_ON/PILOT_MODE/신규 DB/실고객 금지 원칙 유지. 실제 HTTP 쿠키 세션은 기존 HttpOnly 인증을 그대로 쓰며 토큰을 앱 JS로 꺼내지 않는다.
- 소비자 문진 BV-INTAKE-1과 self-evidence BV-SELF-1, 매장 optical-visits/:id는 기존 API 그대로 사용한다. 자가 기록은 실측 및 최종 처방과 구분. 전문 검사/가공/피팅은 기존 OS 단계 화면과 주문별 원본 ID 흐름을 재사용.
- 기존 BVDepth iOS 코드는 폐기하지 않는다. BV-FIT-1/2 JSON 참고 검토 화면을 제공하며 자동 PD 변환 없음. 실제 Swift 모듈 이식, 12회 측정 실기기 검증, Android 카메라 방식 비교는 다음 단계. 기존 원본 ZIP은 이 작업에서 변경하지 않음.
- 제품/예약 API는 기존 계약 활용. 예약의 고객 계정 ID 자동 귀속, 공개 상품의 실제 SKU/재고·가격 확정, 가상 피팅, 보증서/A/S 전용 API, 알림/멤버십은 후속 교정. 착용 후기는 기존 본인 인도 안경 API에만 연결. 실제 결제/처방 자동화 없음.

## 실행

저장소 루트에서 `node --test test/mobile-app.test.js`로 계약/가상 흐름 확인.
OS 개발 서버의 `/mobile.html?role=customer&demo=1` 또는 `/mobile.html?role=store&demo=1`로 브라우저 시연.
실제 파일럿: 개발 브랜치 전용 HTTPS 배포 후 demo 파라미터 없이 접속, 합성 계정으로 확인.

Windows PowerShell에서:

```powershell
cd mobile
npm install
$env:BV_ROLE = 'customer'
npm start
# 매장 앱은 새 터미널에서 BV_ROLE='store'
```

Expo Go의 SDK 호환성 확인 필요. 기본 화면은 WebView 기반이며 기존 BVDepth Swift 코드는 전용 개발용 빌드가 필요하므로 Expo Go에서 TrueDepth 동작을 주장하지 않는다.
독립 APK/서명된 iOS 개발 빌드:

```powershell
cd mobile
npx eas-cli login
npx eas-cli build --platform android --profile customer-preview
npx eas-cli build --platform android --profile store-preview
npx eas-cli build --platform ios --profile customer-preview
npx eas-cli build --platform ios --profile store-preview
```

iOS 내부 배포는 등록된 기기와 Apple 서명 자격이 필요. 유료 계정/빌드 결제는 대표 승인 전 신청하지 않는다. Expo 계정의 각 앱 project ID 등록/서명 필요. 파일럿 URL은 별도 빌드 환경 변수 BV_PILOT_URL을 HTTPS origin으로 설정한다; 공개 버전 아님.

## 현재 진척표 (5개 단계)

| ID | 완료 기준 | 상태 |
|---|---|---|
| M01 | 공통 API·권한·소비자/매장 화면·앱 구조 확정안 | 1차 구현 |
| M02 | 두 앱 골격, 주요 화면, 가상 업무 종단 흐름, 공유 API 어댑터 | 1차 구현 / 테스트 별도 |
| M03 | 두 Android APK와 두 iOS 개발용 빌드 생성 및 실기기 확인 | 미완료 |
| M04 | 격리 OS 동일 고객 데이터 연동, 고객 문진→매장 자동 연결→가공/인도→후기 | 실제 서버/기기 미검증 |
| M05 | TrueDepth 실기기 및 Android 대안·현장 리허설·보안/UX 교정 | 미완료 |

정의된 상위 단계 기준 구현 2/5(40%). 기능 전체 정확도나 출시 진행률과 다르다.
검증 기록: ddb593d9f0ec10b293a04ffc41afc8d2374ceec8 / Actions 52376906121 contracts 성공. 8개 계약 테스트 및 390px/1024px 소비자·매장 브라우저 가상 흐름 모두 통과. 첫 Android 빌드 CI는 setup-android의 구형 SDK tools 설치 실패로 중단. 호스팅 러너의 기존 SDK만 사용하도록 수정.
다음 재개: CI 계약/UI 테스트 및 Android 빌드 결과 확인 → APK/Apple 개발용 설치 경로 확보 → 기존 BVDepth Swift 원본 검토 및 모듈 연결 → 격리 OS 인증/DB 연결 → 단일 가상 고객 종단 시연 → 현장 기준 검증. 운영 main 또는 실제 Railway 운영 DB를 변경하지 않는다.
