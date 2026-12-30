# 파일럿 배포 및 백업·복구
## 목표
운영 Railway 프로젝트/DB와 분리된 신규 서비스 및 신규 PostgreSQL. 실제 계정/서비스를 생성하거나 기존 운영 환경을 변경하지 않았다. 실제 고객 데이터 전에 안경사 실측·권한·법률 및 동의 문구·백업 보존/삭제 정책을 검토한다.

## 별도 환경 준비
- OS 검증은 bv/pilot-batch-20261227, 모바일 통합 검증은 bv/mobile-mvp-20261229의 검증된 커밋에서 **별도** Railway 서비스 및 별도 PostgreSQL 생성. 운영 DATABASE_URL을 복사하지 않는다.
- 해당 DB 연결 문자열, PILOT_INSTANCE_ID (고유 UUID), AUTH_ON=true, DEMO_SEED=off, PILOT_MODE=true 설정. 최초 bootstrap용 PILOT_ADMIN_USER (개별 영문 소문자 ID; 공용 hq/store 계정과 다른 값) / PILOT_ADMIN_PASS (12자 이상) 비밀환경변수. 실제 비밀번호를 소스·문서·로그·대화에 기재하지 않는다.
- 기본 DB TLS는 인증서 검증. 사설 CA가 필요하면 PILOT_CA_FILE. PGSSL=off는 로컬 또는 명시된 사설 연결(PILOT_PRIVATE_NETWORK=true)에서만 가능하며 실제 네트워크는 운영자 확인.
- 동일 설정으로 단 한 번 빈 DB를 명시적으로 등록: `node scripts/pilot-db.js init`. 사용자 데이터가 존재하는 DB에서는 거부.
- `node scripts/pilot-db.js verify`로 마커 확인 후 서버 실행. 파일럿 모드는 DB 마커/인증/데모 비활성 조건 오류 시 서버 시작 자체를 거부한다. 공용 계정 로그인 차단. 개발/데모 모드의 레거시 경로는 유지.
- 최초 관리자 계정으로 직원 초대, 매장 직원의 대면 고객 계정 발급, (가상 고객으로) 권한·동의·철회·착용 응답 확인. 초대 코드는 일회용, 직원 24시간/고객 15분. 고객의 법적/실제 본인확인 책임은 매장. 고객 셀프서비스는 신규 고객 접근 페이지로 한정한다.

## POS 자료
`/pos-connector.html`에서 본사 SKU 매핑 후 매장이 다음 CSV 수신:
판매/반품 헤더: `event_id,receipt,line,sku,date,kind,qty,amount_krw,original_event`.
재고 헤더: `sku,date,count`.
코드는 영문 대문자/숫자/.-_, 날짜 YYYY-MM-DD, 판매 SALE / 반품 RETURN. 반품은 원판매 이벤트 ID 및 동일 상품 코드 필요. 원판매 먼저 수신. 금액은 원화 정수로 0 이상. 정규화 계층에서 개인정보/카드번호를 제거하고 원자료를 별도 승인된 저장소에 보관한다. 수신 원장은 OS 매출/결제·재고를 수정하지 않음. 공급사별 실제 파일/인증 API/환불·복합 결제 사양은 별도.

## 암호화 백업
호환 PostgreSQL 클라이언트(pg_dump, pg_restore)가 필요. 별도 보안 저장소에서 생성한 32바이트 키를 base64로 PILOT_BACKUP_KEY 비밀 환경변수에 설정한다. 키는 저장소/백업 파일과 다른 장소에 권한 분리. 백업 파일에는 실제 개인정보가 포함될 수 있으므로 승인된 비공개 저장소와 보존·삭제 정책을 따른다.
- `node scripts/pilot-db.js backup /approved/private/backup-YYYYMMDD.bvenc`
- AES-256-GCM 암호화, 임시 평문은 권한 0700 디렉터리 안에서 처리 후 제거. 파일 경로 기존 존재 시 거부.
- 주기 실행/클라우드 보존은 운영자 설정 필요. 암호화키 관리, 접근 일지, 백업 성공 모니터링과 복구 시험은 별도 운영 작업.

## 격리 복원 리허설
신규 비어 있는 PostgreSQL 대상만 허용. PILOT_RESTORE_TARGET_URL, 새 UUID PILOT_RESTORE_TARGET_ID 및 동일 값 PILOT_RESTORE_CONFIRM 명시. 소스 DATABASE_URL과 대상은 다르게 설정.
- `node scripts/pilot-db.js restore /approved/private/backup-YYYYMMDD.bvenc`
- 암호화 인증 후 데이터 복원, 대상 마커를 새 UUID로 변경, 모든 기존 세션·초대 토큰 폐기. 원본 데이터베이스에는 쓰지 않는다.
- 대상 환경의 DATABASE_URL과 PILOT_INSTANCE_ID를 새 대상 값으로 변경, verify 후 서버 실행. 실제 가상 고객 업무를 재검증.
- 테스트는 일회용 로컬 PostgreSQL 인스턴스의 격리 DB에서만 자동화한다. 운영 백업/복구 완료라고 보고하지 않는다.

## 모바일 파일럿 앱
- HTTPS origin을 `BV_PILOT_URL`, 해당 DB 마커 UUID를 `BV_PILOT_INSTANCE_ID`로 지정해 빌드. UUID의 SHA-256 지문만 앱에 포함되며 비밀번호나 DB URL은 포함하지 않는다. `GET /api/mobile/pilot-status`가 현재 격리 DB의 마커를 재검증하며 일치하지 않으면 앱이 WebView를 열지 않는다. 인증과 권한 검사를 대체하지 않는다. 복원 후 새 마커로 재빌드해야 한다.
- 가상 계정으로 두 앱의 연결 확인 후 실기기와 현장 테스트를 진행한다. 운영과 별도 환경에 대한 실제 배포는 이 문서의 실행과 구분한다.

## Railway 재배포용 안전한 사전 실행 (0.34)
- 별도 파일럿 서비스의 pre-deploy command로만 `npm run pilot:prepare`를 사용할 수 있다. 운영 서비스에는 적용하지 않는다. 기본 `npm start`는 그대로 두고, 서버 시작부터 엄격한 파일럿 DB 마커 확인을 유지한다.
- 처음 비어 있는 DB를 명시적으로 등록할 때만 `PILOT_ENROLL_CONFIRM`을 새 `PILOT_INSTANCE_ID`와 같은 값으로 지정한다. 빈 DB가 아니거나 이미 있는 마커가 불일치하면 중단하고 데이터를 수정하지 않는다. 정상 마커가 존재하면 DB에 쓰지 않고 확인한다(재배포 가능). 초기 등록 후 확인 변수를 제거하여 이후 자동 등록을 막는다. 기존 `pilot-db.js init`의 빈 DB 전용 절차도 유지한다.
- 실제 Railway 서비스·DB 생성, 변수 설정, 배포 및 운영 접근은 아직 실행하지 않았다.
