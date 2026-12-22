# 05. 시스템 아키텍처 & 로드맵

## 1. 기술 스택

| 계층 | 선택 |
|---|---|
| 프론트/백엔드 | **Next.js 16 (App Router, TypeScript, Cache Components)** — Server Actions + Route Handlers |
| UI | Tailwind CSS + shadcn/ui, 모바일 우선(베트남 사용자 대부분 모바일) |
| 다국어 | Next.js 내장 방식: `src/proxy.ts`(Accept-Language 감지) + `app/[lang]` 라우트 + JSON 사전 (vi 기본 / ko / en) |
| DB | **PostgreSQL** + **Prisma 7**(driver adapter `@prisma/adapter-pg`) + **pgvector**(Phase 2). 개발: `embedded-postgres` |
| 인증 | Phase 0: 이메일+비밀번호(scrypt) + DB 세션(쿠키 토큰의 SHA-256 저장). 전화 OTP·Google·Zalo·Kakao는 Phase 1+ |
| 파일 | S3 호환 스토리지 (서버측 암호화, presigned URL) |
| 비동기 작업 | 큐(BullMQ + Redis 또는 pg-boss) — AI 파이프라인, 알림, 배치 재매칭 |
| AI | Anthropic SDK (`@anthropic-ai/sdk`, Claude Opus 5.5) + 다국어 임베딩 모델 |
| 실시간 | 메시지·봇 스트리밍: SSE |
| 알림 | 이메일(SES 등), Zalo OA, 카카오 알림톡, Web Push |
| 배포 | Vercel 또는 AWS(ECS) + RDS. 리전: 서울(ap-northeast-2) 또는 싱가포르 — 개인정보 국외이전 검토 후 결정 |
| 관측 | Sentry, OpenTelemetry, AI 호출별 토큰·비용 로깅 |

## 2. 구성도

```
┌──────────── Client (Web / PWA, ko·vi·en) ────────────┐
│ 후보자 앱 │ 기관 콘솔(기업/유학원/대학) │ 관리자 콘솔 │ 챗봇 위젯 │
└───────────────┬───────────────────────────────────────┘
                │ HTTPS / SSE
┌───────────────▼───────────── Next.js ─────────────────┐
│  Auth · RBAC 미들웨어 (role / orgId 범위 강제)          │
│  Domain 모듈: profile · opportunity · application ·    │
│              offer · messaging · consent · admin       │
│  Matching 모듈: ruleEngine · retrieval · aiRerank ·    │
│                 guard                                  │
│  Bot 모듈: toolRegistry(권한 주입) · session · stream   │
└──────┬───────────────┬───────────────┬────────────────┘
       │               │               │
┌──────▼─────┐  ┌──────▼──────┐  ┌─────▼──────────────┐
│ PostgreSQL │  │ Queue/Redis │  │ Object Storage(S3) │
│ + pgvector │  │  workers    │  │  (암호화 문서)      │
└────────────┘  └──────┬──────┘  └────────────────────┘
                       │
        ┌──────────────┼───────────────┐
        ▼              ▼               ▼
  Claude API     Embedding API    Notification
  (매칭·설명·     (다국어)         (Zalo/Kakao/
   챗봇·번역)                      Email/Push)
```

## 3. 디렉터리 구조 (예정)

```
b2cMatching/
├─ docs/                       # 본 설계 문서
├─ prisma/schema.prisma
├─ src/
│  ├─ app/[locale]/            # candidate/, org/, admin/ 라우트
│  ├─ modules/
│  │  ├─ matching/ (rules, retrieval, rerank, guard)
│  │  ├─ bot/ (tools, personas, prompts)
│  │  ├─ profile/ opportunity/ application/ consent/
│  ├─ lib/ (ai client, embeddings, i18n, storage)
│  └─ workers/ (rematch, notify, extract)
├─ messages/ko.json vi.json en.json
└─ evals/                      # AI 매칭·챗봇 평가셋
```

## 4. 보안·컴플라이언스 구현 포인트
- RBAC + 행 단위 권한: 기관은 자기 공고의 지원자/동의한 후보자만 조회.
- 블라인드 프로필: Offer 수락 전 연락처·실명 마스킹.
- 감사 로그: 문서 열람, 개인정보 다운로드, 관리자 행위.
- AI 호출 게이트웨이 단일화: 화이트리스트 직렬화, PII 마스킹, 토큰/비용 기록, 프롬프트 버전 태깅.
- 레이트 리밋: 챗봇 사용자당 일일 메시지 수 제한(비용·남용 방지).

## 5. 로드맵

| 단계 | 기간(안) | 범위 | 완료 기준 |
|---|---|---|---|
| **Phase 0 — 기반** ✅ 2026-12-19 | 2주 | 프로젝트 셋업, 인증, 다국어, DB 스키마, 관리자 기관 심사 | 3개 역할 가입·로그인, 기관 승인 |
| **Phase 1 — MVP 공급/수요** ✅ 2026-12-19 | 4주 | 후보자 프로필(취업·유학), 공고/어학과정/대학프로그램 등록, 규칙 엔진 + 적격성 체크, 지원 & 상태 머신 | F1~F4 수동 지원 가능 |
| **Phase 2 — AI 매칭 봇** 🟡 2026-12-19 구현 (실제 Claude 평가 대기) | 4주 | 구조화 추출, 임베딩·검색, AI 재순위·설명, 가드, 추천 피드/역추천, 후보자 상담 챗봇(AI-01/02/03/04/06/09), 평가셋 v1 | 추천 이유 검증 통과율 ≥ 95%, 평가셋 기준 충족 |
| **Phase 3 — 연계·운영** | 4주 | F5 유학원 대행 지원·제휴 관리·조건부 제안, 기관·유학원 챗봇(AI-05/11), 공고 작성 도우미, 메시지 번역, 알림 채널, 통계 | 유학원→대학 대행 지원 흐름 동작 (✅ 2026-12 구현) |
| **Phase 4 — 수익화·확장** (✅ 2026-12-21 구현, 요율은 법무 검토 대기) | 4주 | 구독/정산, 인력송출 파트너(LABOR_AGENT), 영상 자기소개, Pathway 패키지, 졸업생 → E-7 취업 연결 | 유료 기관 확보 |
| **Phase 5 — 신뢰·운영·AI 고도화** (✅ 2026-12-21 구현) | 3주 | 증빙 서류 업로드·운영자 검증(검증 배지), 일일 백업·복구, 상태 점검·오류 기록·운영 화면, 시도 제한·보안 헤더, PWA·웹 푸시, 로컬 다국어 임베딩, 로컬 Whisper 자막 + 번역·요약 | 검증된 프로필 비율, 장애 자동 감지 |
| **Phase 6 — 신뢰·심사·운영 도구** (✅ 2026-12-21 구현) | 3주 | 신고·제재(AD-05), 공고 규칙·AI 심사 큐(AD-02), 적격성 규칙 편집·영향 미리보기·버전(AD-03), AI 봇 관리: 안내 문서 편집·대화 검토·만족도·비용(AD-04, AI-10), 진학 경로 설계(AI-08) | 신고 처리 시간, 보류 공고 오탐률, 상담 만족도 |
| **Phase 7 — 일정·알림·신뢰** (✅ 2026-12-22 구현) | 2주 | 면접·상담 일정(KST/ICT, 통역, .ics, 하루 전 알림)(CO-06, SA-03), 저장 검색·새 글 알림·찜(CA-09), 상담사 계정·배정(SA-07), 유학원 검증 실적·후기(SA-08), 만 18세 미만 보호자 동의(CA-10) | 면접 확정률·노쇼율, 저장 검색 알림 클릭률, 상담 후기 작성률 |

## 6. 서비스 오픈 전 결정·확인 필요 사항
1. 한국 **국외/국내 유료직업소개사업** 등록 여부와 수익 모델 범위 (법무 검토)
   - 1-1. Phase 4 구현 값은 **안**: 요금제 BASIC 월 290,000원 / 5,000,000₫ / $220, PRO 월 790,000원 / 13,500,000₫ / $590, 채용 확정 수수료 연봉(최소 월급 × 12)의 7%, 대학 등록 확정 학기 등록금의 10%, 유학원 상담 계약 50,000원 / 1,000,000₫ / $40. 후보자 무료. 값은 `src/lib/domain/billing.ts` 한 곳에서 바꿉니다
   - 1-2. 인력송출: 베트남 Law 69/2020/QH14상 인가 기관만 송출 가능 — 기관 인증 때 송출 허가번호를 운영자가 확인
2. 베트남 측 송출·유학 상담 파트너 선정(인가 기관) 및 계약 구조
3. 데이터 저장 리전, 국외 이전 동의 문구 (한국 PIPA·베트남 개인정보보호법)
4. 상담 챗봇 실행 방식: Managed Agents(운영 간편) vs 직접 호스팅(데이터 통제)
5. 임베딩 모델 선정(외부 API vs 자체 호스팅)
6. 초기 공급 확보 전략: 베트남 진출 한국 기업·유학원·대학 파일럿 기관 목록
