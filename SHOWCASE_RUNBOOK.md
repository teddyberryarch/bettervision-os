# BETTERVISION OS 공개 시연 (2026-12-28)
## 시연
- 공개 URL: https://bettervision-os-production.up.railway.app/showcase/
- 운영 홈페이지의 '새 검안실 · 가상 시연 열기' 링크로 이동 가능.
- 추천 순서: 검안 워크스페이스 → 가상 사례 '일반 검안' 또는 '반복 응답 불일치' 불러오기 → 근거리 불편 예시에서 근용 범위 검토 → 시표 실험/비교 분기 → 측정·착용 기록 → 프레임 마스터.
- 가상 데이터, 소프트웨어 검증임을 설명. 실제 임상 검안 완료, 실제 AI 모델 성능, 도수 자동 결정, 실장비 연동을 주장하지 않는다.
## 배포 구조
- 개발 브랜치 edd8ef0302edb15ca579c56828e673746c248547 / CI 52283196449 전체 성공.
- 운영 main 141a420c2fd30afa94f7a58f4a251f3bc2b534d1 / Railway 자동 배포 성공. 기존 main b91fdc3에서 1개 커밋으로 시연 스냅샷 분리.
- main: showcase-public/은 검증한 화면/자산 42개만 복제, showcase-server.js는 명시적 허용목록과 가상 상품 API, /showcase 경로로 API 및 자산 URL 재매핑, 모든 쓰기 요청 차단. 기존 app의 server.js는 mount 2줄만, public/index.html에 링크 1줄만 추가. DB, 인증, 업무 API, 기존 UI는 그대로.
- /showcase/health는 데모 서버 자체 상태. 전체 Railway 데이터베이스의 상태는 아님.
- 다음 업데이트는 개발 브랜치에서 코드·CI 검증 후 동일 파일 SHA를 스냅샷으로 반영. 개발 브랜치와 main이 분기되었으므로 검증 없이 main을 덮어쓰거나 force push 금지.
- 실제 고객 데이터 파일럿은 PILOT_RUNBOOK.md에 따른 별도 Railway 서비스, DB·개인 계정·실측 검증 필요. 시연용으로 기존 시스템의 보안설정 또는 DB를 해제하지 않는다.
