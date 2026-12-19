# 03. 데이터 모델 (PostgreSQL + Prisma, pgvector)

> 구현 시 `prisma/schema.prisma`의 기준이 되는 초안. 필드는 핵심만 표기.

## 1. ERD 개요

```
User ─┬─ CandidateProfile ─┬─ JobPreference
      │                    ├─ StudyPreference
      │                    ├─ LanguageScore (TOPIK/IELTS…)
      │                    ├─ Experience / Education
      │                    └─ Document (암호화 저장)
      │
      └─ OrgMember ── Organization (COMPANY | STUDY_AGENCY | UNIVERSITY | LABOR_AGENT)
                           ├─ JobPosting          (기업)
                           ├─ AgencyService       (유학원 상담 서비스 상품)
                           ├─ UniversityProgram   (대학: 어학연수 D-4 / 학위 D-2)
                           └─ AgencyPartnership   (유학원 ↔ 대학 제휴)

Opportunity (다형: JobPosting | AgencyService | UniversityProgram 공통 매칭 대상)
AgencyEngagement (학생 ↔ 유학원 상담·위임 관계, F3) ── 대행 Application (F5)

Match (후보자 × Opportunity: 규칙판정 + AI 점수 + 설명) ── MatchFeedback
Application ── ApplicationEvent
Offer (기관 → 후보자 제안, 조건부 입학 포함)
Conversation ── Message (사람 간 메시지)
BotSession ── BotMessage ── BotToolCall (AI 봇 대화 로그)
EligibilityRule (관리자 편집 규칙)
KnowledgeDoc ── KnowledgeChunk (상담 챗봇 지식베이스, 임베딩)
Consent, AuditLog, Report, Translation
```

## 2. 주요 엔티티

### 2.1 사용자·조직
```prisma
enum Role { CANDIDATE ORG_MEMBER ADMIN }
enum OrgType { COMPANY STUDY_AGENCY UNIVERSITY LABOR_AGENT }
enum Locale { ko vi en }
enum VerifyStatus { PENDING VERIFIED REJECTED }

model User {
  id         String  @id @default(cuid())
  email      String? @unique
  phone      String? @unique
  role       Role
  locale     Locale  @default(vi)
  createdAt  DateTime @default(now())
  candidate  CandidateProfile?
  memberships OrgMember[]
}

model Organization {
  id          String   @id @default(cuid())
  type        OrgType
  nameKo      String
  nameVi      String?
  nameEn      String?
  country     String   // "KR" | "VN"
  region      String   // 시/도 또는 tỉnh/thành
  bizRegNo    String?  // 사업자등록번호 / ERC
  ieqasCertified   Boolean? // 대학: 유학생 관리 역량 인증
  agencyLicenseNo  String?  // 유학원: 인가/등록 번호
  verifyStatus VerifyStatus @default(PENDING)
}
```

### 2.2 후보자
```prisma
model CandidateProfile {
  id          String @id @default(cuid())
  userId      String @unique
  birthDate   DateTime
  gender      String?          // 선택, AI 입력에서 제외
  residence   String           // VN 성/시
  goals       String[]         // ["JOB_KR","JOB_VN","STUDY_LANG","STUDY_DEGREE"]
  summary     String?          // 자기소개 (원문)
  summaryLang Locale
  completeness Int @default(0) // 0~100
  embedding   Unsupported("vector(1024)")? // 프로필 요약 임베딩
  updatedAt   DateTime @updatedAt
}

model JobPreference {
  candidateId String @id
  workCountries String[]   // ["KR","VN"]
  jobCategories String[]   // 표준 직무 코드
  minSalary     Int?
  salaryCurrency String    // KRW | VND
  currentVisa   String?    // 이미 한국 체류 중인 경우 (D-2, D-10 …)
  availableFrom DateTime?
}

model StudyPreference {
  candidateId String @id
  levels      String[]     // ["LANG","BACHELOR","MASTER","PHD"]
  majors      String[]
  regions     String[]
  intake      String       // "2027-03"
  budgetKrwPerYear Int?
  provableFundsUsd Int?    // 재정 증빙 가능 금액
  highestEdu  String       // HIGH_SCHOOL | COLLEGE | BACHELOR | MASTER
  gpa         Float?
}

model LanguageScore {
  id   String @id @default(cuid())
  candidateId String
  test   String   // TOPIK_I | TOPIK_II | IELTS | TOEFL | INTERNAL
  level  Int?     // TOPIK 급수 1~6
  score  Int?
  takenAt DateTime
  verified VerifyStatus @default(PENDING)
}

model Document {
  id   String @id @default(cuid())
  ownerId String
  kind   String   // DIPLOMA | TRANSCRIPT | TOPIK | BANK_BALANCE | PASSPORT ...
  storageKey String      // S3 key (서버측 암호화)
  sensitive  Boolean     // PASSPORT 등 → LLM 전달 금지
  verified   VerifyStatus @default(PENDING)
}
```

### 2.3 기회(Opportunity)
세 종류를 별도 테이블로 두고, 매칭은 공통 인터페이스로 처리한다.

```prisma
enum OppType { JOB AGENCY_SERVICE UNIV_PROGRAM }

model JobPosting {
  id        String @id @default(cuid())
  orgId     String
  workCountry String       // KR | VN
  title     String
  category  String
  visaTypes String[]       // KR 근무: ["E-7-1","E-7-4","D-10","F-2"...]  (E-9 금지)
  minTopik  Int?
  minExperienceMonths Int?
  salaryMin Int
  salaryMax Int?
  currency  String
  housing   Boolean
  region    String
  description String
  descLang  Locale
  status    String         // DRAFT | REVIEW | OPEN | CLOSED
  embedding Unsupported("vector(1024)")?
}

model AgencyService {          // 유학원 상담 서비스 상품
  id String @id @default(cuid())
  orgId String
  title String
  levels String[]              // ["LANG","BACHELOR","MASTER"]
  scope  String[]              // CONSULT | APPLY_PROXY | TRANSLATION | VISA | DORM | PICKUP
  feeAmount Int                // 학생에게 받는 수수료 (공개 필수)
  feeCurrency String           // VND | KRW | USD
  consultLangs String[]        // ["vi","ko","en"]
  branches String[]            // 오프라인 지점 지역, 빈 배열이면 온라인 전용
  online Boolean
  description String
  descLang Locale
  status String                // DRAFT | REVIEW | OPEN | CLOSED
  embedding Unsupported("vector(1024)")?
}

model UniversityProgram {
  id String @id @default(cuid())
  orgId String
  level String             // LANG(부설 어학당, D-4-1) | BACHELOR | MASTER | PHD
  major String?            // LANG이면 null
  intake String            // "2027-03"
  durationWeeks Int?       // 어학연수 기간
  minEdu String?           // HIGH_SCHOOL ...
  minTopik Int?
  minIelts Float?
  minGpa Float?
  tuitionKrwPerSem Int
  dormKrwPerSem Int?
  scholarships Json        // [{condition:"TOPIK>=5", rate:0.5}]
  minFundsUsd Int?
  acceptsAgencyApplications Boolean @default(true)
  embedding Unsupported("vector(1024)")?
}

model AgencyPartnership {      // 유학원 ↔ 대학 제휴
  id String @id @default(cuid())
  agencyOrgId String
  universityOrgId String
  status String                // REQUESTED | ACTIVE | SUSPENDED | ENDED
  since DateTime?
  @@unique([agencyOrgId, universityOrgId])
}

model AgencyEngagement {       // F3: 학생 ↔ 유학원
  id String @id @default(cuid())
  candidateId String
  agencyOrgId String
  serviceId String?
  counselorId String?          // 담당 상담사 (OrgMember)
  status String                // REQUESTED | ACCEPTED | CONSULTING | CONTRACTED | IN_PROGRESS | COMPLETED | DECLINED | CANCELLED
  consentId String?            // 열람 권한 위임 동의
  createdAt DateTime @default(now())
}
```

### 2.4 매칭 결과
```prisma
enum Eligibility { ELIGIBLE NEEDS_ACTION INELIGIBLE }

model Match {
  id           String @id @default(cuid())
  candidateId  String
  oppType      OppType
  oppId        String
  eligibility  Eligibility          // 규칙 엔진 판정 (AI가 변경 불가)
  failedRules  Json                 // [{ruleId, message, howToFix}]
  vectorScore  Float                // 임베딩 유사도
  aiScore      Int?                 // 0~100, AI 재순위
  aiReasons    Json?                // {ko:[], vi:[], en:[]} 각 이유는 근거 필드 참조
  aiGaps       Json?                // 보완점
  modelVersion String?              // 프롬프트·모델 버전
  direction    String               // TO_CANDIDATE | TO_ORG
  status       String               // SUGGESTED | VIEWED | INTERESTED | DISMISSED | APPLIED
  createdAt    DateTime @default(now())
  @@unique([candidateId, oppType, oppId, direction])
}

model MatchFeedback {
  id String @id @default(cuid())
  matchId String
  userId  String
  rating  Int       // +1 / -1
  reason  String?
}
```

### 2.5 지원·제안
```prisma
model Application {
  id          String @id @default(cuid())
  candidateId String
  oppType     OppType
  oppId       String
  status      String     // 02 기능명세 §9 상태머신
  matchId     String?
  draftedByAi Boolean @default(false)
  submittedByAgencyId String?   // F5 유학원 대행 지원
  studentConfirmedAt DateTime?  // 대행 지원 시 학생 확인 필수
  submittedAt DateTime?
}
model ApplicationEvent { id String @id; applicationId String; from String; to String; actorId String; note String?; at DateTime @default(now()) }

model Offer {
  id String @id @default(cuid())
  orgId String
  candidateId String
  oppType OppType
  oppId String
  conditions Json?     // 조건부 입학: {topikMin:4, scholarship:0.3}
  status String        // SENT | ACCEPTED | DECLINED | EXPIRED
}
```

### 2.6 AI 봇·지식베이스
```prisma
model BotSession {
  id        String @id @default(cuid())
  userId    String
  persona   String     // CANDIDATE_ADVISOR | ORG_ASSISTANT | PROFILE_INTERVIEWER
  locale    Locale
  externalSessionId String?  // 매니지드 에이전트 세션 ID 등
  escalatedTo String?        // 사람 상담 이관 시 담당자
  createdAt DateTime @default(now())
}
model BotMessage  { id String @id; sessionId String; role String; content String; tokensIn Int?; tokensOut Int?; at DateTime @default(now()) }
model BotToolCall { id String @id; messageId String; tool String; input Json; output Json?; requiresConfirm Boolean; confirmedAt DateTime? }

model KnowledgeDoc   { id String @id; title String; locale Locale; source String; version Int; updatedAt DateTime }
model KnowledgeChunk { id String @id; docId String; text String; embedding Unsupported("vector(1024)") }
```

### 2.7 규칙·컴플라이언스
```prisma
model EligibilityRule {
  id        String @id @default(cuid())
  appliesTo String        // JOB_KR | JOB_VN | AGENCY_SERVICE | UNIV_LANG | UNIV_DEGREE
  code      String        // "MIN_TOPIK", "MIN_FUNDS", "MIN_EDU", "VISA_ALLOWED", "AGE_MIN"...
  params    Json          // {source:"opportunity.minTopik"} 또는 고정값
  severity  String        // HARD(불가) | SOFT(보완 필요)
  messageKo String
  messageVi String
  messageEn String
  active    Boolean @default(true)
  effectiveFrom DateTime
}

model Consent  { id String @id; userId String; kind String; version String; grantedAt DateTime; revokedAt DateTime? }
// kind: PRIVACY | CROSS_BORDER | AI_PROCESSING | SHARE_WITH_ORG:<orgId> | AGENCY_DELEGATION:<orgId> | GUARDIAN
model AuditLog { id String @id; actorId String; action String; target String; at DateTime @default(now()) } // 민감정보 열람 포함
```

## 3. 인덱스·보안 메모
- pgvector `ivfflat`/`hnsw` 인덱스: `CandidateProfile.embedding`, 각 Opportunity `embedding`, `KnowledgeChunk.embedding`.
- 민감 필드(여권번호, 잔고 금액 원본)는 애플리케이션 레벨 암호화, `Document.sensitive=true`는 AI 파이프라인 접근 불가.
- AI 입력 직렬화 함수는 **화이트리스트 필드만** 내보낸다 (성별·생년월일 원본·사진 제외, 나이는 규칙 엔진에서만 사용).
