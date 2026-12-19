# b2cMatching — 베트남 ↔ 한국 취업·유학 AI 매칭 플랫폼 (가칭 K-Bridge VN)

베트남 구직자·유학 희망자를 한국 기업(국내/베트남 진출), 유학원, 한국 대학(부설 어학당 포함)과 연결하는 다자간 매칭 시스템. 매칭은 **AI 매칭 봇**이 수행하며, 비자·재정·어학 필수요건은 규칙 엔진이 먼저 판정한다.

## 설계 문서
1. [서비스 기획서](docs/01-product-plan.md) — 이해관계자, 5개 매칭 흐름, 수익모델, 법규 체크리스트
2. [기능 명세서](docs/02-functional-spec.md) — 역할별 기능, AI 봇 기능, 지원 상태 머신
3. [데이터 모델](docs/03-data-model.md) — Prisma 스키마 초안, pgvector
4. [AI 매칭 엔진](docs/04-matching-engine.md) — 규칙 필터 → 검색 → AI 재순위·설명 → 검증, 다국어 상담 챗봇
5. [아키텍처·로드맵](docs/05-architecture-roadmap.md) — Next.js + PostgreSQL 구성, 단계별 일정

스택: Next.js (TypeScript) · PostgreSQL + Prisma + pgvector · Claude API · 한/베/영

## 개발 환경 실행

Node 22(nvm)만 있으면 됩니다. 개발용 PostgreSQL은 `embedded-postgres`가 `.data/pg`에 띄웁니다.

```bash
npm install                 # prisma generate 포함
cp .env.example .env        # 처음 한 번
npm run db:start            # 터미널 1: 개발 DB (Ctrl+C로 종료)
npm run db:migrate          # 터미널 2: 마이그레이션
npm run db:seed             # 관리자 계정 생성 (.env의 ADMIN_EMAIL / ADMIN_PASSWORD)
npm run db:seed:demo        # (선택) 인증된 데모 기관 4곳 + 공고·과정 + 데모 후보자 (.env의 DEMO_PASSWORD)
npm run dev                 # http://localhost:3000 → /vi, /ko, /en
```

검사: `npm run typecheck`, `npm run lint`, `npm test` (규칙 엔진·상태 머신 단위 테스트), `npm run build`

데모 계정 (db:seed:demo): `demo.candidate`, `demo.company.kr`, `demo.company.vn`, `demo.agency`, `demo.university` — 모두 `@example.com`

## 구현 범위

### Phase 1 — 공급/수요 MVP
- 후보자 프로필: 기본 정보·학력·경력·목표·취업/유학 희망 조건·어학 성적, 완성도 계산
- 기관별 등록: 기업 채용 공고(한국 근무 / 베트남 현지), 유학원 서비스(수수료 공개 필수), 대학·어학당 과정 — 임시저장 → 게시 → 마감 (게시는 인증 기관만, E-9 서버 차단)
- 기회 찾기: 유형·국가·직무·과정 필터, 후보자 로그인 시 항목마다 적격성 배지
- 규칙 엔진(`src/lib/domain/eligibility.ts`): HARD 미충족 = 지원 불가, SOFT·정보 없음 = 보완 필요. 지원 시 서버에서 재검증
- 지원(F1·F2·F4)과 유학원 상담 신청(F3): 기관별 프로필 제공 동의 기록, 중복 방지
- 상태 머신(`src/lib/domain/workflow.ts`): 기관은 단계 진행·불합격, 후보자는 제안 수락·취소. 한국 입국이 필요한 경우에만 비자 단계. 모든 전이 이력 기록
- 연락처는 면접(상담 수락) 단계부터 기관에 공개
- 아직 없음: F5 유학원 대행 지원(Phase 3), AI 추천·번역(Phase 2), 알림, 파일 업로드

### Phase 0 — 기반
- 다국어 라우팅(vi/ko/en, 브라우저 언어 자동 감지) 및 언어 전환
- 회원가입: 후보자 / 기업 / 유학원 / 대학 / 인력송출기관, 필수 동의(개인정보·국외이전) 기록
- 로그인·로그아웃(DB 세션), 보호 페이지 접근 제어
- 기관 회원 대시보드(심사 상태 표시), 관리자 기관 심사(승인/반려 사유, 감사 로그)
- Prisma 스키마: 문서 03의 핵심 엔티티 (임베딩 컬럼은 Phase 2)
