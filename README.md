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
npm run db:seed:samples     # (선택) 샘플: 채용 공고·유학원 서비스·대학 과정·후보자 각 30개 (가상 데이터)
npm run db:seed:knowledge   # 상담 챗봇 안내 문서 (비자·TOPIK·사기 주의 등, 공식 출처 링크)
npm run dev                 # http://localhost:3000 → /vi, /ko, /en
```

검사: `npm run typecheck`, `npm run lint`, `npm test` (규칙 엔진·상태 머신·Guard 단위 테스트), `npm run build`, `npm run eval:matching` (평가셋 v1, 규칙 모드·무료)

AI 기능(추천 재순위·자기소개 구조화·상담 챗봇)은 `.env`에 `ANTHROPIC_API_KEY`를 넣으면 켜집니다. 키는 Claude Console에서 발급하고 직접 `.env`에 넣으세요(저장소·채팅에 올리지 않음). 키가 없으면 규칙 기반 추천만 동작합니다. `npm run eval:matching -- --ai`는 실제 Claude를 호출하므로 요금이 발생합니다.

운영: https://chaohan.bzcom.vn (devsrv-2, systemd). 재배포 `deploy/devsrv2/deploy.sh`, 절차는 [deploy/README.md](deploy/README.md)

데모 계정 (db:seed:demo): `demo.candidate`, `demo.company.kr`, `demo.company.vn`, `demo.agency`, `demo.university` — 모두 `@example.com`

## 구현 범위

### Phase 3 — 연계·운영
- F5 유학원 대행 지원: 유학원 → 대학 제휴 요청·승인(`/[lang]/org/partners`), 학생이 상담 중인 유학원에 지원 대행 위임(언제든 철회, 철회하면 확인 전 초안 취소), 유학원이 규칙 엔진으로 걸러진 과정에 지원서 초안(`/[lang]/org/students`) → 학생이 확인·프로필 공유 동의 후 제출 → 대학 접수. 학생 확인 전 초안(`PENDING_STUDENT`)은 대학에 보이지 않음
- 대행 규칙(HARD): 과정이 대행 지원 허용, 제휴 ACTIVE, 학생 위임 — 초안 작성과 학생 확인 때 두 번 판정
- 조건부 입학 제안: 대학이 TOPIK/IELTS 조건·장학금·기한을 걸어 제안 → 학생 수락 → 대학이 '조건 충족 확인'(서버가 프로필 성적으로 다시 확인) → 합격. 제안 중에는 바로 합격 처리 불가
- 제휴 유학원 성과 지표(제출·제안·합격·입학·비자 거절·취소·합격률)
- 메시지(`/[lang]/messages`): 지원·상담 1건 = 1:1 대화, 서류 검토(상담 수락) 이후 열림. 버튼을 누를 때만 AI 번역(원문 유지, 번역 캐시), 후보자가 쓴 글은 AI 동의자만 번역
- 공고 설명 자동 번역: 저장 후 백그라운드로 한·베·영 번역, 상세 화면은 보는 사람 언어로(원문 펼침)
- 공고 작성 도우미(AI-07): 메모 → 폼 항목·3개 언어 설명·경고(차별 표현, E-9·수수료, 비현실적 약속, 누락 정보). 저장은 사용자가 직접
- 기관·유학원 AI 도우미(`/[lang]/org/assistant`, AI-05/11): 기관 id는 서버가 주입, 조회 도구만, AI 동의자 정보만 전달(이름·연락처 제외)
- 알림: 화면(헤더 종, `/[lang]/notifications`) + 이메일(SMTP 설정 시, 사용자별 끄기). 20종 이벤트, 받는 사람 언어로 작성
- 운영 통계 `/[lang]/admin/stats`: 지원 퍼널, 추천→지원 전환, AI 재순위 비율·만족도·Guard 제거율, AI 실행 상태, 기관별 성과
- 아직 없음: 파일 업로드(성적표·서류), 실제 메일 서버 연결(운영 `.env`에 SMTP 값 필요)

### Phase 2 — AI 매칭 봇 (설계: docs/04)
- 파이프라인(`src/lib/matching/`): 규칙 엔진 → 사전 점수(직무 40·어학 30·조건 20·성장 10)로 상위 15건 → Claude Opus 5.5 재순위·이유·보완 행동(3개 언어, 구조화 출력) → Guard → 저장
- Guard(`guard.ts`): 입력에 없는 기회·필드 제거, 이유의 숫자는 그 필드 값·관련 요건 값만 허용, 나이·성별·출신 등 차별 표현 제거, 보완 행동은 규칙이 지적한 항목에만. 통과율이 낮으면 1회 재요청
- AI 처리 동의(Consent `AI_PROCESSING`): 동의한 사람만 AI에 전달, 이름·생년월일·연락처·거주지는 보내지 않음. 미동의·키 없음·오류 시 규칙 기반으로 대체
- 후보자 추천 피드 `/[lang]/matches` (이유 펼침, 👍👎), 프로필 저장 시 백그라운드 재계산
- 기관 역추천 `/[lang]/org/opportunities/[id]/matches` (블라인드: 이름·연락처 없음)
- 자기소개 → 구조화 추출(사용자가 체크한 항목만 반영)
- 후보자 상담 챗봇 `/[lang]/chat`: 직접 호스팅(Messages API 스트리밍 + 서버 도구 8개), 사용자 권한으로만 조회, 쓰기 없음(지원서는 초안만), 비자·제도 질문은 안내 문서 근거·출처 표시, 거절 시 이관 안내, 대화 180일 보관
- 모든 AI 호출: 서버측 fallback(`fallbacks: "default"`), 거절 처리, 호출 기록(`AiRun`: 토큰·Guard 통계)
- 규칙 추가: `VISA_STATUS` — F-2·F-4·F-5·F-6·H-2·D-10·E-7-4만 받는 공고는 해당 체류 자격(E-7-4는 E-9·E-10·H-2 포함) 보유자만 지원 가능
- 평가셋 v1 (`eval/matching-v1.ts`, 6개 사례: 제외 규칙·상위 적중·프롬프트 주입·차별 표현)
- 아직 없음: 실제 Claude로 측정한 평가 결과(키 필요), 임베딩 검색(pgvector, 데이터가 늘면 추가)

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
