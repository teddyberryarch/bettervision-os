# BETTERVISION MOBILE — 0.7 (소비자·PRO 운영 화면 동기화)

기준: 2026.12.29 / OS 검증 커밋 5d8bdc83a98497d9aa11b7ee88c13383d4d944ec / 공통기준 v3.

## 구조 및 구현 기준

- 앱 두 개, 공통 코드 한 벌. 소비자 com.bettervision.customer, 매장 com.bettervision.pro. 본사 별도 앱 없음.
- 첫 구현은 Expo + React Native WebView 하이브리드. 화면/업무 흐름은 동일 OS의 모바일 전용 화면과 기존 웹 모듈을 재사용한다. 앱 내부 탐색/뒤로/홈은 네이티브 컨테이너. 별도 DB, 검안 알고리즘, POS 없음.
- 기본 빌드는 오프라인 가상 데이터만 사용한다. 서버 대체 제품이 아닌 시연 도구. 두 별도 앱/파일의 오프라인 저장소는 서로 동기화되지 않는다. 통합 데모에서는 한 화면에서 소비자/매장 앱을 전환하며 하나의 메모리 내 가상 고객을 공유한다. 새로고침하면 초기화한다.
- 소비자 앱: 제품 탐색·관심 상품, 사전 문진, 자가측정, 가상 시표 응답, 예약, 진행 주문 및 인도 안경, 착용 후기. PRO: 예약 확인/방문, 고객 조회, 제출 자료 열람, 동의→안면 실측→검안 완료 확인→상품·렌즈·사이즈/가공→피팅→인도→후속 관리. 가상 매장 실측 값과 고객 자가측정 원본을 별개로 관리한다. 프로토타입은 가상 처방 또는 임상 판정값을 만들지 않는다.
- 0.3 가상 기능: 소비자 관심 상품 목록·접수 예약 취소·안경별 A/S 접수/상태·알림 설정/현재 상태 내역. 매장 운영 관리·SKU/사이즈 재고 조정/이력·주문 생성 시 재고 차감·주문 상태·고객 분류/다음 관리 CRM·A/S 접수→확인→방문 안내→완료. 전 기능 한 가상 고객/한 메모리 상태로만 연결. 별도 실제 저장소/API를 만들지 않는다. 권한·가상 재고·A/S 상태 검증 포함. POS는 외부 연동 원칙을 유지하며 가상 결제 기능도 만들지 않는다.
- 0.4 실제 연결: `/mobile.html`은 엄격한 `PILOT_MODE=true`/`AUTH_ON=true`에서만 실데이터 모드가 열리며 `demo=1`은 오프라인 합성 시연 유지. 별도 DB가 아닌 기존 `bookings`에 nullable 고객 ID/요청 ID/목적 및 예약 상태만 추가. 고객 계정에서 매장·이름·연락처를 도출하며 입력 반복 없이 예약/취소, 매장 계정은 본인 지점의 연결 예약만 방문 확인. 기존 공개 예약과 동일 정원/트랜잭션 잠금, 취소는 정원에서 제외. 이전 예약은 계정 미연결로 표시, 자동 귀속하지 않음. 주문은 workorders/fit_results/bv_eyewear에 실제 연결된 상태만 소비자에게 표시. 매장 재고/가공 주문 조회는 기존 `/api/inventory`, `/api/workorders` 재사용(모바일 재고 쓰기·POS 판매 미구현). CRM/A/S 전용 상태·관심상품·알림 설정은 여전히 가상 데모만 지원.
- 파일럿 빌드는 격리 OS origin만 지정. 기존 production URL은 빌드 설정에서 거부. 서버 AUTH_ON/PILOT_MODE/신규 DB/실고객 금지 원칙 유지. 실제 HTTP 쿠키 세션은 기존 HttpOnly 인증을 그대로 쓰며 토큰을 앱 JS로 꺼내지 않는다.
- 소비자 문진 BV-INTAKE-1과 self-evidence BV-SELF-1, 매장 optical-visits/:id는 기존 API 그대로 사용한다. 자가 기록은 실측 및 최종 처방과 구분. 전문 검사/가공/피팅은 기존 OS 단계 화면과 주문별 원본 ID 흐름을 재사용.
- 기존 BVDepth iOS 코드는 폐기하지 않는다. BV-FIT-1/2 JSON 참고 검토 화면을 제공하며 자동 PD 변환 없음. 실제 Swift 모듈 이식, 12회 측정 실기기 검증, Android 카메라 방식 비교는 다음 단계. 기존 원본 ZIP은 이 작업에서 변경하지 않음.
- 제품/예약 API는 기존 계약 활용. 예약의 고객 계정 ID 자동 귀속, 공개 상품의 실제 SKU/재고·가격 확정, 가상 피팅, 보증서/A/S 전용 API, 알림/멤버십은 후속 교정. 착용 후기는 기존 본인 인도 안경 API에만 연결. 실제 결제/처방 자동화 없음.

## 실행

저장소 루트에서 `node --test test/mobile-app.test.js`로 계약/가상 흐름 확인.
OS 개발 서버의 `/mobile.html?role=customer&demo=1` 또는 `/mobile.html?role=store&demo=1`로 브라우저 시연.
통합 시연: `/mobile.html?demo=1&role=customer&lab=1`. 소비자 앱에서 가상 계정을 열어 문진·예약·관심 상품을 입력한 뒤 PRO 앱으로 전환, 고객 선택 및 7단계 진행 후 소비자 앱에서 내 안경 기록과 후기, PRO에서 확인 처리. 개발자 계정이나 실제 OS 접근 필요 없음.
대표 테스트: `BETTERVISION_Connected_Demo.html`을 내려받아 Edge/Chrome에서 열고 상단 `테스트 방법` 또는 `소비자 앱` 선택. 소비자/PRO 전환 버튼은 같은 가상 고객 데이터를 유지한다. 예약, 문진, 참고값, 제품, 매장 업무, 인도, A/S를 순서대로 시험. 이후 PRO 홈→운영 관리에서 주문·재고·CRM 변경. 새로고침하면 초기화. 별도 파일은 독립 데이터로 테스트하며 두 개 창 사이 자동 동기화 없음. 실제 스마트폰 브라우저, 앱 설치 또는 실제 고객 자료 입력은 아직 검증되지 않음.
독립 HTML 3개를 생성하려면 저장소 루트에서 `node mobile/scripts/embed-demo.cjs /path/to/demo-output` 실행. 개별 소비자/매장 데모와 데이터를 공유하는 통합 데모를 생성한다.
실제 파일럿: 개발 브랜치 전용 HTTPS 배포 후 demo 파라미터 없이 접속, 합성 계정으로 확인. `PILOT_RUNBOOK.md`의 별도 DB/마커/개별 계정 절차 적용. CI는 `test/mobile-live-browser.py`를 새 로컬 PostgreSQL `bv_mobile_pilot`에서 실행하며 외부 DB URL을 거부한다. 기존 OS HTTP 회귀도 별도 일회용 DB에서 실행한다.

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

iOS 내부 배포는 등록된 기기와 Apple 서명 자격이 필요. 대표 결정(2026.12.29): 개발자 등록은 테스트 완료 후 진행. 당분간 HTML/브라우저 데모로 전체 기능을 먼저 완성하고, 등록/빌드·실기기 서명 및 디버깅은 후속. 파일럿 URL은 별도 빌드 환경 변수 BV_PILOT_URL을 HTTPS origin으로 설정한다; 공개 버전 아님.

## 현재 진척표 (5개 단계)

| ID | 완료 기준 | 상태 |
|---|---|---|
| M01 | 공통 API·권한·소비자/매장 화면·앱 구조 확정안 | 1차 구현 |
| M02 | 두 앱 골격, 주요 화면, 가상 업무 종단 흐름, 공유 API 어댑터 | 1차 구현 / 테스트 별도 |
| M03 | 두 Android APK와 두 iOS 개발용 빌드 생성 및 실기기 확인 | 미완료 |
| M04 | 격리 OS 동일 고객 데이터 연동, 고객 문진→매장 자동 연결→가공/인도→후기 | 격리 PostgreSQL CI 1차 통과(0.4) |
| M05 | TrueDepth 실기기 및 Android 대안·현장 리허설·보안/UX 교정 | 미완료 |

정의된 상위 단계 기준 구현 3/5(60%). 기능 전체 정확도나 출시 진행률과 다르다.
검증 기록: 기존 Actions 52376906121/52377450844/52379412627/52381313239 contracts 성공. 0.4 Actions 52385186712 contracts 및 live-pilot 전부 성공(격리 PostgreSQL CI에서 실제 독립 고객/직원 계정, 기존 OS HTTP 회귀). Android 빌드는 수동 dispatch 전용이며 등록/설치 단계에서 재개.

### 0.5 고객관리 확장
- 고객 관심 상품: 계정 귀속 저장/해제, 실제 카탈로그 SKU 확인. 소속 매장의 기록 동의 고객 CRM만 조회.
- A/S: 기존 as_cases 테이블에 인도 안경 ID와 요청 중복 방지 및 중간 상태를 추가. 접수 → 확인 → 방문 안내 → 원인/조치 필수 종결. 웹 OS와 동일한 열림/종결 상태. 소비자에게 내부 원인·조치·매장 메모를 노출하지 않음.
- 기존 매출 기반 7일째 aftercare 행: 고객 앱 응답 → PRO 판별(적응 확인/다시 맞춤) → OS 기존 재확인/A/S 경로를 재사용.
- PRO CRM: 기존 customers.seg 분류(신규/단골/재방문), 기존 recall_log 실제 연락 기록 및 recallList 대상 조회. 마케팅 발송·실제 푸시·결제 없음.
- 계약 테스트 14개 및 기존 OS·확장 모바일 종단 테스트 실행 대상. 외부 Railway 스테이징 또는 실기기 검증은 별도. 재고 조정, 실제 알림 발송, 외부 POS 결제를 모바일에서 새로 구현하지 않는다.
다음 재개: 기존 BVDepth Swift 원본 및 네이티브 연결 → Android/iOS 실기기 설치용 빌드와 별도 스테이징 → 현장 교정. 운영 main 또는 실제 Railway 운영 DB 변경 없음.

### 0.6 소비자 화면 동기화
- 기존 OS 소비자 모바일 화면을 기준으로 상품 설명·굴절률·참고 프레임 추천·디자인 미리보기·견적 및 상품 상담·본인 실측/구매/검사/멤버십 기록을 연결했다. 기존 카탈로그·가격 정책을 사용한다.
- 상담은 기존 pickups에 계정·상품·이전 안경 ID와 함께 기록하되 결제와 가공 지시를 만들지 않는다. 실제 AR·TrueDepth는 별도다. 격리 DB 및 15개 계약 테스트 통과.

### 0.7 PRO 기존 OS 운영 화면 동기화
- 매장 휴대폰 현황판, 접객 데스크(예약·모바일 상담·최근 견적), 공급 및 발주 현황, 본사 공지, 일별/월간 매출 집계를 공통 DB와 연결. 발주/결제/세무는 기존 OS 및 외부 POS의 실제 업무 화면에 연결하며 자동 확정하지 않는다.
- 상품 상담은 접수 → 확인 → 완료 또는 취소로 별도 처리한다. 이전 예약/주문 접수 상태의 모바일 상담도 PRO에서 안전하게 전환한다. 기존 웹 OS에서 모바일 상담을 가공 상태로 변경하지 못하도록 구분했다. 기록 동의와 소속 매장 권한 필요.
- Android 미등록 오프라인 설치 데모 빌드: `Mobile MVP` Actions의 수동 실행 또는 전용 개발 브랜치 커밋 메시지에 `[apk]` 표시 시 소비자·매장 APK 빌드를 시작한다. Android SDK 설정 액션으로 SDK 초기화; 실제 APK 산출물 성공 여부와 설치 여부는 따로 기록한다. 운영 서버 접근 없음. iOS 번들 검사는 실제 Apple 서명 및 실기기 설치를 대체하지 않는다.
- 상위 단계 M01/M02/M04의 1차 구현 3/5(60%). M03은 APK 산출와 설치, iOS 실기기 설치까지 확인해야 완료; M05는 측정 정확도·파일럿·교정이 필요하다.

### 0.8 Android 설치 산출 및 iOS 코드 검증
- 2026.12.29 GitHub Actions run 52470869762: contracts(16개 계약 및 화면 검사), live-pilot(분리 PostgreSQL), customer/store Android assembleRelease 및 APK 서명 검증 전부 성공.
- [소비자용 Android APK ZIP](https://github.com/teddyberryarch/bettervision-os/actions/runs/52470869762/artifacts/18123338346) / [매장용 Android APK ZIP](https://github.com/teddyberryarch/bettervision-os/actions/runs/52470869762/artifacts/18123597303). GitHub 로그인 후 ZIP 압축을 풀어 app-release.apk 설치. Google Play 개발자 등록 불필요. 데모는 합성 데이터 기반의 독립 저장소이며 앱 간 실제 무선 동기화 또는 운영 DB 접속을 하지 않는다. 휴대폰 실기기 설치 여부는 아직 미확인.
- iOS: 커밋 메시지 `[ios]` 또는 수동 실행 시 Apple 서명 없이 macOS Xcode에서 두 역할별 Release 시뮬레이터 .app 컴파일을 검사한다. 번들 ID·실행 파일·JS 번들을 검증한다. 이 산출물은 실제 iPhone에 설치할 수 있는 IPA가 아니며 TrueDepth 검증을 할 수 없다.
- iPhone 기본 화면은 SDK 호환 Expo Go(LAN 개발 서버, `npx expo start --go`)로 별도 확인할 수 있다. 기존 Swift 소스/네이티브 모듈은 Expo Go에서 동작하지 않으며 Mac/Xcode 실기기 빌드 절차가 필요하다. 기존 TrueDepth 0.7 ZIP 원본 확보 후 네이티브 연결; 측정 코드 임의 재작성 금지.
- 전체 3/5(60%) 유지: Android APK 산출 2/2, 실기기 설치 0/4, iOS 네이티브 검증 시작. M03 완료는 Android/iOS 두 앱 모두 실제 단말 실행 확인이 기준. M05는 원본 측정 코드 연결·정확도 및 현장 검증.

### 0.9 Windows + iPhone 홈 화면용 웹 데모
- iOS 시뮬레이터 CI run 52487281303: Mac 러너에서 두 역할의 job이 실제 단계 실행 전 취소됨. 실패 작업 재시도에서도 두 job 취소; 원인 로그 없음. iOS 네이티브 컴파일 성공/IPA 산출로 기록하지 않는다.
- Windows PC와 같은 사설 LAN에서 `node mobile/scripts/export-phone-demo.cjs mobile/scripts/phone-demo`로 두 앱의 합성 데이터 데모를 생성. `mobile/scripts/START_BETTERVISION_DEMO.cmd` 실행 후 출력 주소를 Safari에서 열어 각 홈 화면에 추가. 서버는 지정한 사설 IPv4의 8765 포트에만 연결하고, 생성된 명시적 데모 경로만 제공한다. 운영 DB/API 연결 없음, 방화벽 설정 변경 없음. Python 3 필요.
- 로컬 정적 파일 및 HTTP 루트/소비자/매장/manifest/icon 테스트, 경로 제한 404 검증 완료. 실제 iPhone 네트워크 접속 및 홈 화면 등록 미확인. 홈 화면 웹앱은 네이티브 IPA, TrueDepth 측정, OS 실연동과 구분한다.
- SDK54 프로젝트에 맞는 Expo Go iOS 배포 여부는 현재 SDK 정책에 따르며, Expo Go를 무료 설치 경로로 보장하지 않는다. Apple 유료 계정 없이 네이티브 개인 실기기 테스트 시 Mac/Xcode Personal Team 서명 필요. 창업자 현재 Windows만 사용. 다음: iOS 컴파일 러너 확보, 기존 BVDepth Swift 원본을 연동한 후 적합한 개인기기 서명 경로 확인, 파일럿.
- 3/5(60%) 유지, Android APK 2/2·실기기 설치 0/4. 


### 0.26 예약 시간 정원 및 매장 일정 조회 (2026.12.30)
- 0.25(da8dfba)의 정확한 예약/상담/견적 원본 연결을 유지한다. 소비자 날짜·시간 정원 확인은 본인 계정의 소속 매장과 기존 bookings만 조회하며 취소 건 제외, 최대 2명 기존 규칙 유지, 다른 고객 이름·연락처 미포함. 확인은 조회 시점이며 영업시간·휴무 여부를 보장하지 않는다. 최종 예약은 기존 트랜잭션 정원 검증·중복 요청 보호를 그대로 적용한다.
- PRO 날짜 선택 조회와 전체 예약 전환, 기존 동의·동일 매장·검안 담당 권한을 유지한다. 합성 오프라인 데모도 동일 정원 표현과 날짜 필터를 사용한다.
- 로컬 25/25 모바일 계약 테스트 및 변경 JS/Python 구문 검증 통과. 격리 PostgreSQL·브라우저 회귀는 이 커밋의 Actions로 별도 확인. 중간 네이티브 빌드 및 실기기 설치는 대표 지시대로 보류, 운영 main/Railway 변경 없음. 남은 작업: 전체 화면·업무 진행현황 교정, BVDepth Swift 원본 확보/통합, 최종 빌드 및 실기기/현장 검증.

### 0.27 주문 진행 상태 공통 투영 (2026.12.30)
- 소비자와 PRO에 동일한 원본 기반 주문 진행 표시를 적용한다. 가공 지시서, 동일 고객·지점·주문의 피팅 기록, 해당 주문의 실제 인도 기록을 읽고 매장 내부 작업 상태는 별도로 표시한다. 처방·결제·완료 상태를 임의 생성하지 않는다.
- PRO 접객 데스크는 선택 날짜의 예약을 별도 조회하며 이전 날짜나 다른 화면의 제한된 예약 목록을 재사용하지 않는다. 날짜·매장·계정 변경 시 오래된 응답은 폐기하고 방문 확인 후 재조회한다.
- 로컬 계약 검사 26/26 및 변경 JS/Python 구문 검사 통과. 0.26~0.27 격리 DB/브라우저 테스트는 원격 CI에서 확인 예정. 기존 0.16 네이티브 설치 산출물 및 운영 Railway는 변경하지 않는다.

### 0.28 방문 일정 완료 (2026.12.30)
- 매장 방문 확인된 정확한 예약만 안경사가 명시적으로 방문 완료 처리할 수 있다. 방문 완료는 검안·제조·인도·매출 확정과 별개다. 기존 예약 테이블 및 동의·권한·지점 스코프 사용, 동일 요청 재실행 안전, 타 매장·취소·미방문·동의 철회 차단. 소비자 앱 동일 예약 기록에 반영한다.
- 로컬 모바일 계약 27/27 통과. 격리 API·브라우저 회귀에 예약 잔여 정원, 날짜 필터, 방문 완료 경로를 추가. 별도 네이티브 빌드/실기기 설치는 최종 통합 후 진행.
