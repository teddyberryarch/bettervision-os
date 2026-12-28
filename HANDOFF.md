# BETTERVISION OS — 재개 지점
2026-12-27 KST · BV-06B/07/08/09/10 및 PILOT-01 묶음
기존 운영 main b91fdc3. 이전 검증 브랜치 bv/resume-20261227 (0c4c4d6)와 draft PR #1은 재사용 가능. 운영 반영은 승인 대기였으며 이번 작업도 별도 검증 브랜치 bv/pilot-batch-20261227에서 진행. 실데이터/운영 환경 미변경.
- 기존 안경 등록, 재조정 전후, 프레임 실측, 가공지시서 발행값 대조, 매장 품질 지표, 동일 제품 재조정 내역 기반 참고, 파일럿 설정 CLI 추가.
- DB 변경은 기존 테이블을 변경하지 않는 새 관찰 테이블/인덱스만 사용; 서버 기존 동의·매장 잠금과 트랜잭션 유지.
- 로컬 node --test 10 통과/1 DB 제외, JS 구문 검사. 다음: GitHub Actions의 격리 DB 및 모바일·PC 회귀 실행/결과 확인, 필요 시 수정.
- CI 통과 시 운영 반영 승인/배포 확인이 별개로 남는다. 실제 고객 DB 격리·권한·백업과 TrueDepth/검안 장비 및 조제 계산 실측 검증 후에만 파일럿 시작.
- 이후 실제 프레임 SKU/제조 마스터와 연결, 측정·광학 계산 표준, 현장 사례 기준 검증, 전체 업무 테스트.

## 추가 확인 및 재개 지점
- f67335a / PR #2: 11/11 테스트 통과(실제 PostgreSQL 격리 DB 포함), 모바일 390px·PC 1280px 통과 (Actions 52099882208).
- 이후 PILOT-01 고객 ID 기반 공개 경로 일부 차단, PILOT-02 인증 HTTP 전체 흐름 테스트 추가. 실행 결과는 최신 GitHub Actions에서 확인. 실제 결제/POS 연결은 미검증. AUTH_ON=true에서는 본인 인증 미구현 고객 셀프서비스를 일부 직원 전용으로 제한.
- 정확한 다음 작업: 최신 CI 실패 시 로그 확인 및 수정, 통과 시 PR #2 변경 검토 → 별도 스테이징 DB/운영환경 권한/백업 및 복구/개인별 직원 계정/고객 인증 설계 → 필요시 창업자 승인 후 배포. 실제 안경사·기기·프레임을 통해 측정과 광학 정확도 확인.
- 최종 검증: c51629a (Actions 52100547398) CI 전체 녹색. 기본 11/11 + 인증 실서버 통합 1/1 + 모바일/PC. PR #2에는 두 개발 묶음이 포함된다. main은 기존 b91fdc3, 운영 Railway 변경 없음.
- 다음 실제 작업은 기능 추가보다 별도 파일럿 환경 확보와 전체 접근권한/백업 검증 및 POS 연동 경로, 실제 프레임 마스터/측정 실물 검증. 고객 셀프서비스 인증(고객 소유권 검증)도 복구해야 한다. 직접 main 반영은 창업자 명시 승인 후 별도 진행.

## C단계 구현 우선 묶음 — 정확한 재개 위치
신규 frame-master.js, /api/frame-master (본사 등록·매장 조회·고객 검토용 작업·판매 참조), /frame-master.html, /master-order.html, /development.html. 기존 상품/결제 흐름 유지. 승인된 조합의 특정 부품 버전과 실측 입력, 최신 확정 검안을 지시서에 보존. 외부 POS 참조는 안경별 인도에 연결되고 본사 단순 참조 수 집계, 결제·재고 미변경. 과거 작업표 수정 없음.
C-01/02/03 구현, C-04/05/06 미완료. 새 통합 시나리오(test/pilot-http.test.js)와 모바일/PC 스모크 추가; 최신 CI 로그 확인 후 필요시 수정. 이전 c51629a 테스트 증거는 그대로.
실제 상품 등록, POS 사양, 제조/호환 및 실측 검증, 실제 계정·백업·환경 구축 남음. main b91fdc3 및 Railway 운영 변경 없음. 다음엔 C-04~06을 큰 묶음으로 진행하되 외부 POS 사양/접근이 없으면 연동 계약만 구현하고 실제 연동은 구분.
- 최종 확인: 1e2315b / Actions 52126214940 전체 성공. C-01~03 1차 구현/가상 DB·HTTP 검증, 모바일/PC 기존 회귀 및 신규 페이지 데모 스모크 통과. 다음 C-04~06(실 POS 상품 매핑·인증·파일럿 DB/복구), 실물/실측 검증 별도. PR #2 최신 브랜치에서 이어간다. 운영 반영은 별도 승인.

## 12/28 C-04~06 구현 우선 묶음
pos-connector.js(외부 정규화 CSV 원장/매핑/대조), identity.js(개별 계정+별도 고객 인증/착용 응답), pilot-env.js 및 scripts/pilot-db.js(엄격 마커/암호화 백업/빈 대상 복원), 각 신규 UI와 PILOT_RUNBOOK.md. 6개 C 작업축 모두 1차 구현. CI 결과 확인 대기. 테스트는 /test/pilot-http.test.js 확장 및 /test/pilot-environment.test.js(신규 일회용 DB), 브라우저 데모 확인.
정확한 다음 재개: CI 로그 실패 시 수정 → 성공 시 별도 Railway/DB 개설 승인 및 공급사 POS 샘플·장비·실물 준비 → PILOT_RUNBOOK 실행 → D 현장 검증. 기존 main b91fdc3/Railway 운영 변경 없음. 실제 POS 연결, 보안 최종 감사, 고객 확인 정책, 실제 백업 일정/보존·현장 운영 미완료.
- 최종 검증 1ae0c5c / Actions 52128879404 전체 성공. C 6/6 작업축 1차 코드 및 합성 데이터/로컬 격리 DB 검증, 실제 운영 준비와 보안·법률·실측 검증 별도. 다음 D-01: 별도 Railway 환경 및 신규 DB (PILOT_RUNBOOK.md) 개설 승인/접근 확보, 코드 검증 버전 배포 및 가상 고객 화면 확인. 공급사 POS 실 파일·제품 실측 및 장비 수신 사양도 수집. 기존 운영 main 미변경.

## 12/28 핵심 검안 개발로 전환 (가장 최신 작업)
창업자가 POS 자체 개발 동결, 지능형 굴절검사 및 AI 검안 판단 보조 우선으로 방향을 수정. 기존 C 단계는 보존한다. MASTER_PLAN/BACKLOG/DEVELOPMENT_RULES의 새 항목이 우선.
EX-01~04: public/guided-exam.html 및 assets/exam-core.js, guided-exam.js/css, refraction-core.js, optical-visits.js; BV-EXAM-1 원본 시도와 결과 분리, 불확실 응답·누락·재확인 분기, 기존 고객 동의/최종 처방 원자 저장, 미확정 검사 재개(이전 기록 접두사와 동의·지점 확인), HQ 기록 집계. 기존 결과입력 화면 유지. 실제 AI 모델 미연동, 규칙 기반 초기 확인 기능임. 로컬 17 통과/1 DB 제외. GitHub CI에서 새 guided-exam 단위, 실제 HTTP PostgreSQL, 복원 및 PC/모바일 화면 검증 실행. 운영 main 미변경.
재개: CI 결과 확인 및 실패 수정, EX-05 안경사 기준 분기 및 예외·정답 사례 수립, EX-06 장비 사양/파일/포트 확보, EX-07 별도 환경에서 실제 검사 비교. 코드의 임상 기준 승인 및 현장 검증 필요. EXAM_PROTOCOL.md 참조.
- 검증 완료: 2dc13b8, Actions 52220393480 전체 녹색. 신규 7 + 기존 11 + 인증 HTTP/격리 DB 1 + 백업 복원 1 = 20/20, 모바일·PC 화면 회귀 성공. 새 코드는 PR #2 검증 브랜치에 있다. 다음은 EX-05/06/07. 운영 main 직접 병합 및 실고객 입력은 별도 승인·환경 확보와 전문가/실기기 검증 전 금지.

## 12/28 이어서 진행: EX-05A / EX-06A
검증 브랜치에서 BV-EXAM-2와 BV-EVIDENCE-1 근거 분석/원주 표기 변환/근거별 검토, 반복 타각 파일 수신(BV-AR-CSV-1)과 원본 출처/검사자 선택, 가상 사례실 및 오프라인 QA 계약 구현. 기존 v1 기록 호환. 실제 모델/API·임상 검증·장비 직접 연동 미완료. 로컬 24 통과/1 격리 DB 제외, 16 자체 가상 사례 일치. CI 확인 후 필요시 수정.
다음 EX-05B: 숙련 안경사 기준 분기표/임상 사례·검사 환경과 시표·반복 오차 검증 및 실제 AI 모델 격리 평가. EX-06B: 아버님 매장 등 실제 자동굴절검사기/렌즈미터/포롭터 모델명과 장비 출력 형식/연결 사양 확보. EX-07 별도 Railway 및 실측 파일럿. POS 동결, 운영 main 미변경. EXAM_PROTOCOL.md와 /development.html 참조.
- 검증 완료: daff797, Actions 52269533761 전체 녹색. 신규 및 이전 검안 14 + 기존 단위/격리 DB 11 + 인증 HTTP 1 + 백업 복원 1 = 27/27; 모바일·PC 및 신규 사례실·파일 흐름 검증 성공. 다음 EX-05B·EX-06B·EX-07, 이후 BV-MEASURE/OPTICS/LEARNING의 실제 검증. 사용량 중단 시 이 지점에서 재개. 구체적 임상 알고리즘은 안경사 확인과 실제 평가 자료 확보 후 개발하며 운영 main 및 실데이터는 변경하지 않는다.

## 12/28 — 최신 작업 EX-10A / EX-05C
코드: public/chart.html, assets/chart-core.js/chart-ui.js/chart.css/refraction-plan.js, guided-exam.html/JS/CSS, exam-core.js, optical-visits.js, test/chart-core.test.js, test/pilot-http.test.js, test/eyewear-browser.py. v3 시표 원본/기존 기록 분리, 선행 단계 확인 및 기존 조건 재사용. 로컬 단위 19/19. 먼저 GitHub CI 결과 확인·실패 수정. 이후 EX-10B (환자 화면 및 시표 검증), EX-05D (구면/MPMVA·JCC·적녹·양안·근용 검증된 분기 및 구체 렌즈 변경 흐름), EX-05B 실제 모델 평가, EX-06B 장비 사양, EX-07 격리 파일럿. 실제 시력 또는 처방의 자동 판정, 임상 정확도, 직접 장비 연동·실제 AI 검증 아직 없음. POS 동결, 운영 main/Railway 미변경.
- 9ab8967 / Actions 52271593640 모두 성공. 자동 테스트 32/32, 모바일·PC 및 새 시표 실험/검안실 저장 연결 회귀 완료. 다음 재개는 EX-05D와 EX-10B: 실제 안경원 검안 폭을 넓힐 분기 기준안 및 사례를 전문가 검토 가능하게 만들고, 분리된 환자 시표 화면과 실제 보정·장비 사양을 준비. EX-05B/06B/07은 계속 미완료. 검증 브랜치 PR #2만 반영, 운영 배포 없음.

## 12/28 — EX-05D1 / EX-11A / EX-10B1 (최신)
BV-EXAM-4 원본: public/assets/exam-decision.js, exam-core.js, guided-exam.html/JS, optical-visits.js. 기존 비교의 맥락 및 A/B 응답 분석, 구면 실측 시력 비교, JCC 기록 차이, 적녹/양안 및 사위/근용 수치, 10종 기능검사 원본. 환자용 팝업 chart-display.html/chart-display.js/CSS/chart-render.js, chart-ui/core의 BV-CHART-2 표시 출처 및 표시 확인·중단. v1~v3/BV-CHART-1 호환. 단위 26/26. 다음 GitHub Actions 결과 및 수정, 이어 EX-05D2 전문가 검증 규칙과 임상 종료/렌즈 조정, EX-11B 기능검사 전문가 검토, EX-10B2 실측/전용 시표, EX-05B 실제 모델 및 EX-06B 장비 스펙, EX-07 파일럿. POS 및 운영 main 미변경.
- 91c3d3d / Actions 52273673261 모두 성공 (39/39 자동 테스트 + 16 기존 가상 사례 + 모바일·PC 통합 UI). 다음 재개 EX-05D2: 숙련 안경사 검토용 구면/MPMVA, JCC, 적녹, 양안, 근용 실제 도수 변경/종료 분기 및 합성 사례·정답 검증을 실험 모드에서 설계. 기존 코드의 관찰 기반 분기와 실제 임상 기준/처방 생성은 구별. 사용자 승인 및 장비·현장 검증 필요 사항과 EX-05B/06B/07 유지. 기존 운영 main/Railway 변경 없음.

## 12/28 — EX-06C / EX-12A (최신)
public/assets/instrument-core.js, instrument-ui.js, exam-core.js, guided-exam.js/CSS/html, refraction-core.js/refraction.js, optical-visits.js, server.js 사진 blob 허용, scripts/bv-device-ocr.py, DEVICE_INTEGRATION.md. v5의 장비 데이터 원본/미리보기/확인, 종류·출처·행·회차, 사진/원시텍스트 로컬, Web Serial 수신 쓰기 없음, 키패드 및 수동 증감, 선택검사 일괄 해당 없음. 로컬 31/31, 합성 출력지 실제 Tesseract OCR 및 엄격 파싱 성공. 다음 CI 결과 및 필요시 수정, EX-06D 매장 기종/포트/샘플 확인과 실제 장비 연결, EX-05D2/EX-12B 일반 검안 최우선 분기 및 검증, EX-07 별도 검토 환경. 기존 운영 main/Railway 미변경. POS 동결.
- d8cd724 / Actions 52276886867 전체 성공, 44/44 자동 테스트, 실제 DB 원본 보존·모의 직렬 및 모바일/PC UI까지 확인. 다음 EX-06D: 창업자에게 실제 자동굴절검사기·렌즈미터·포롭터 모델/뒷면 포트/개인정보 가린 출력지 사진을 받아 제조사 규격 확인 및 수신 어댑터 구축. 동시에 EX-05D2/EX-12B 일반 검안 판단·필요 검사 선별을 우선. EX-07 별도 검토 환경, 운영 main/Railway 변경 없음.

## 12/28 — 최신 작업 EX-12B1 / EX-05D2A
FOUNDER_VISION.md 별도 비전 로그를 신설하며 창업자 논의 시 지속 누적. public/assets/exam-route.js, exam-core.js, guided-exam.js 및 refraction-core.js/optical-visits.js BV-EXAM-6 범위 변경 이력 및 선택검사 검토 안내. public/refraction-simulation.html 및 assets/refraction-simulation*.js에 6개 합성 비교/반복·불확실·제한 분기. 신규 test/exam-route.test.js 및 HTTP/화면 회귀. 로컬 38/38 및 합성 10/10.
재개: CI 결과 확인/수정 → EX-05D2B 숙련 안경사와 실제 렌즈 조정/종료 기준 및 검증 사례 확보, EX-12B2 선택검사 적응증/예외 검증, EX-06D 실제 장비 모델/출력 확보, EX-05B 실제 AI 모델 평가, EX-07 별도 파일럿 환경. 생산성/숙련도 편차 축소 가설은 현장 검증 지표로 전환. POS 및 운영 main/Railway 변경 없음.
- 최종 확인: adf20c6 / Actions 52279291799 전체 성공(51/51 자동 + 합성 비교 사례 10/10 + 모바일·PC 화면). 다음은 EX-05D2B/EX-12B2 전문가 검토 및 실제 수준의 검안 판단 기준/사례, EX-06D 장비 기종/출력, EX-05B 모델 실험, EX-07 별도 검토 환경. 운영 배포 없음. 전략적 논의는 FOUNDER_VISION에 누적.

## 12/28 — DEMO-01 시연 준비
showcase-server.js와 /showcase.html 및 public/assets/showcase.css, exam-demo.js, guided-exam.* 수정. 가상 기록 3종으로 일반 검안/선택검사/불일치 검토, 시표/제품/착용 화면을 연결. /showcase 네임스페이스 별도 허용목록과 POST 차단, DB에 연결하지 않는 시연 서버. 테스트 test/showcase.test.js, test/showcase-browser.py. 로컬 50 통과/DB 3 미실행, CI 예정. Railway 대시보드 로그인 필요; 운영 DB·권한은 수정하지 않는다. 별도 서비스 최우선, 기존 Railway 자동배포 수단만 이용할 수 있으면 main의 기존 업무 코드·DB는 그대로 두고 검증된 /showcase 경로만 배포할 방안 검토.
- DEMO-01 완료: 검증 브랜치 edd8ef0, CI 52283196449 (53/53 자동, PC·모바일 기존 + 시연 전용 회귀). 실제 Railway 성공 main 141a420c2fd30afa94f7a58f4a251f3bc2b534d1, https://bettervision-os-production.up.railway.app/showcase/ . 실제 접속 및 일반 가상 검안 20/20 표시, 홈 링크 검증. 운영 DB/업무 모듈 변경 없음.
- 중요: 이제 개발 브랜치와 main이 분기되었음(기준 b91fdc3). main에는 읽기 전용 시연 스냅샷만 있음. 다음 동기화 시 main의 /showcase 마운트 및 홈 링크와 showcase-public/를 보존하고 실제 운영 모듈 배포를 시연 배포와 구분. 전체 PR #2 병합·파일럿은 아직 안 함. 다음 개발은 EX-05D2B, EX-12B2, EX-06D, EX-05B, EX-07. 시연 수정은 검증된 브랜치 SHA에서 필요한 허용목록 자산만 동일 스냅샷으로 반영하고 실제 Railway 배포 확인. SHOWCASE_RUNBOOK.md 참조.

## 12/28 — UX-01 기존 검안 화면 개선
창업자 요청: 기존 OS 전체 구조·디자인·사업개요·접객 흐름 유지, 기존 검안 과정에서 필요한 자동화만 통합, 하루 내 안경사 교육 목표. FOUNDER_VISION FV-005 기록.
기존 public/exam.html에 exam-assist.js/css, 장비 양안 출력 수치 명시적 미리보기/선택/확인 후 기존 입력란, 시표, 타각 참고와 수동 입력 조정, 양안 추가검사 판단. 기존 legacy 저장 형식 보존; 전체 원본 provenance는 상세 검안에서만. guided-exam 기본/상세 모드 개선, 기존 시연 화면 디자인 통일. test/exam-assist.test.js, 브라우저 기존 exam 흐름 및 기본 모드 회귀. 로컬 52 통과/3 격리 DB 미실행. CI 확인 후 기존 운영 exam 페이지에 안전한 개선만 반영; 실제 파일럿 후 EX-05D2B/06D 등 진행.
- 최종 UX-01: 개발 6e5656b / Actions 52286759266 성공(55/55 자동 + PC·모바일·격리 DB/API·백업 회귀). 실제 운영 main e2342c96d28e93c50d56addba6d6af642af0a2c6 Railway 성공, 기존 홈과 /exam.html 실제 확인 및 가상 타각값 OD/OS 적용 검증. 기존 DB·인증·업무 흐름 변경 없음. /showcase는 시연만 유지, 홈의 별도 시연 홍보 제거. 전체 개발 브랜치 병합 아님.
- 정확한 다음 작업: OS_INTEGRATION_MAP.md와 FV-005를 먼저 읽고 main과 검증 브랜치 차이를 비교한다. 특히 기존 exam.html과 상세 기록/기존 고객 식별·결과저장을 한 경로에서 쓰도록 통합하는 설계를 우선한다. 실제 조작 순서와 검사별 가이드를 기존 단계 안에서 개선, 숙련 안경사 검토(EX-05D2B/EX-12B2), 실제 기종·출력 샘플(EX-06D) 확보. 최초 방문자에게 두 이중 검안 시스템을 선택시키지 않는다. 실측·실장비 연결·임상 판단 및 고객 원본·완전 파일럿(EX-07) 미검증. POS 동결. 전체 시스템 리뉴얼이나 새 전용 홈 생성은 하지 않는다.

## 12/28 — UX-02 기본 검안 원본·실고객 저장 단일화
기존 exam.html 내부에 기본 검사 원본 BV-BASIC-1, basic-exam-core.js 및 basic-exam-ui.js 추가. 문진에서 명시적 동일지점·본인 고객 선택/기록 동의, 나안·현용·교정시력 및 거리 분리, 타각 방법·가져온 구조화 장비 출력과 선택 회차 보존, 자각·구면/선택검사 검토, 근용 검사와 보류, 결과에서 관찰/확정 구분. 미확인 수치 추정 금지, VD 기본값·임의 굴절률 추천 제거. 기존 /api/optical-visits에 basic 원본 호환 추가, 기존 vision_exams 원자 기록 및 requestId 재시도. 최종 저장 확인 이후만 기존 테 판정 URL에 고객 ID 전달. 상세 검안은 시연·연구 보조; 실제 원본의 완전한 상세 비교/시표/장치 연동은 계속 미완료.
로컬 56/56 + 격리 DB 3 미실행. 브라우저 실행환경 chromium 바이너리 부재로 로컬 실브라우저 미검증. 새 CI에서 59개 자동, PC/모바일 기존+가상 인증 저장 스모크 확인 필요. 다음: CI 확인·실패 수정 → 기존 main과 차이 최소 반영 및 Railway 검증 여부 결정 → 실제 기본/고급 검사 통합과 EX-05D2B/EX-12B2, EX-06D, EX-05B 및 분리 파일럿. 졸업/면허·실제 임상 안전 검증 대체 아님. POS 동결.

## 2026-12-29 — UX-03 기존 검안 단계 시표 응답 원본 연결
직전 UX-02 최종 검증: 232c4627afc98f90e0e63e01615a5223ae3b5c2a / Actions 52295525420 성공(59/59 자동 및 이전 모바일·PC 회귀). 운영 main e2342c96d28e93c50d56addba6d6af642af0a2c6는 별도.
UX-03: 기존 exam.html의 나안/현용·자각/교정·근용 단계에서 선택 항목별 시표 실험을 모달 내 실행. 검안 화면의 입력값을 잃지 않고 BV-BASIC-2 원본(chartRuns)에 보정·거리·제시/응답·중단·환자 화면 출처를 별도로 보존. 고객·현재 단계·창·토큰 검사, 중복/한도/범위 검증, 시표 원본만으로 시력/처방 완결 불가. 기존 BV-BASIC-1 읽기·쓰기 호환, 자동 임상 판정 없음. 동의 확인 없는 단독 시표 실험은 검안 저장과 분리. 새 화면/새 업무 경로 대신 기존 단계 통합.
로컬 자동 60 통과/DB 3 생략. 로컬 Chromium 런처는 있으나 실제 바이너리 누락으로 화면 회귀는 GitHub Actions에서 확인. 기존 B1 이력 및 환자/매장 연동과 시표 원본 DB 재시도·변조 거부 테스트 포함. 다음: CI 결과 확인·필요 시 수정, 기존 기본 검안 고객 이력에서 원본 및 범위별 기록 명확화, EX-05D2B/EX-12B2 전문가 검토, EX-06D 실제 장비 기종/출력, EX-10B2 실측 시표 표준, EX-07 격리 파일럿. POS 동결, 전체 운영 PR 병합 및 임상/실물 검증은 별도.
- 최종 검증 완료: 199641f0c0c6ac3171f42eab95aa685f5af9b3c2 / Actions 52325801928 success. 검안/시표/기존 회귀 단위 50/50 + 별도 DB 테스트 11/11 + 인증 HTTP 1/1 + 암호화 백업·격리 복원 1/1 = 63/63. PC 1280px 및 모바일 390px 가상 고객 업무에서 시표 원본 연결, 외부 창 메시지 차단, 직접 입력 시력·거리 유지, 취소, 단일 저장, 기존 가공 링크 검증 성공. 격리 DB에서 기본 v2 원본·기존 v1 호환·잘못된 검사 범위 및 동일 요청 변조 거부 확인. 별도 쇼케이스 회귀 통과. 실매장 PC/실제 디스플레이·기기·임상 및 운영 배포는 미검증. 다음 재개 UX-04: 기본 검안 고객 이력의 시력+시표 원본+장비 출처 및 보류/확정 기록 조회를 기존 흐름에 통합하고, 별도 상세 검안과 중복 입력을 줄여 나갈 것. 장비 실사 및 전문가 검증은 지속 병행.
