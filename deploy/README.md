# 운영 배포

## 현재 운영: chaohan.bzcom.vn — devsrv-2 (Docker 없이 systemd)

```
사용자 ─HTTPS→ 123.25.30.53:443 ─→ dev-svr-1 nginx (인증서: certbot)
                                     └─→ devsrv-2 192.168.100.22:3100  chaohan-app (Next.js standalone)
                                                                        └─→ 127.0.0.1:54330 chaohan-db (PostgreSQL)
```

| 위치 (devsrv-2) | 내용 |
|---|---|
| `~/apps/chaohan/.env` | 운영 비밀값 (chmod 600, git 밖). 템플릿: `deploy/devsrv2/env.example` |
| `~/apps/chaohan/releases/<시각>-<커밋>/` | 빌드된 릴리스 (최근 3개 보관) |
| `~/apps/chaohan/current` | 실행 중인 릴리스 링크 |
| `~/apps/chaohan/pg`, `pgdata` | PostgreSQL 실행 파일·데이터 |
| `~/apps/chaohan/data/{videos,documents}` | 영상 자기소개·증빙 서류 (`.env`의 `DATA_DIR`, chmod 700, 릴리스와 따로 보관 — 백업 대상) |
| `~/apps/chaohan/data/models` | 로컬 임베딩 모델 캐시 (multilingual-e5-small, 처음 한 번 받음 ~130MB, 백업 제외) |
| `~/apps/chaohan/backups` | 일일 백업 (DB `db-<시각>.jsonl.gz` + 파일 스냅샷 `data-<시각>/`, 14일, `last.json` = 마지막 결과) |
| `~/apps/chaohan/whisper` | 영상 자막용 whisper.cpp + 모델 (`install-whisper.sh`) |
| `~/.config/systemd/user/chaohan-{db,app}.service` | 서비스 (원본: `deploy/devsrv2/`, linger로 재부팅 후 자동 시작) |
| `~/.config/systemd/user/chaohan-{backup,health,ai}.timer` | 매일 03:30 백업 · 5분 상태 점검 · 10분 로컬 AI 작업 (deploy.sh가 설치·갱신) |

### 재배포
커밋한 뒤 devsrv-2에서:
```bash
deploy/devsrv2/deploy.sh          # HEAD 배포 (다른 커밋·태그: deploy.sh <ref>)
```
새 릴리스 빌드 → `prisma migrate deploy` → 안내 문서 갱신 → 전환 → 재시작 → `/vi` 응답 확인. 실패하면 이전 릴리스로 자동 복구합니다(DB 마이그레이션은 되돌리지 않음). 커밋 안 된 변경은 배포되지 않습니다.

### 운영 화면 (Phase 6)
- 안내 문서: 배포 때 `db:seed:knowledge`가 코드의 문서로 덮어쓰지만, 운영자가 `/ko/admin/knowledge`에서 고친 문서(수정 표시 ✎)는 그대로 둡니다. 코드 버전으로 되돌리려면 그 문서의 `editedAt`을 비운 뒤 다시 배포합니다
- 적격성 규칙: `/ko/admin/rules`에서 저장하면 바로 적용됩니다(서버가 60초마다 다시 읽음). 설정이 하나도 없으면 코드 기본값(v0)
- 신고·공고 심사: `/ko/admin/reports`, `/ko/admin/moderation`. AI 심사는 `ANTHROPIC_API_KEY`가 있을 때만 돌고, 없으면 규칙 검사만 합니다

### 운영 화면 (Phase 7)
- 주기 작업: `.env`에 `JOBS_SECRET`(임의 값, `openssl rand -hex 32`)이 있으면 `chaohan-ai.timer`가 10분마다 `POST http://127.0.0.1:3100/api/jobs`를 불러 면접·상담 하루 전 알림과 저장 검색 새 글 알림을 보냅니다. 없으면 이 둘은 꺼져 있습니다
- 구성원 초대·보호자 동의는 메일(SMTP)이 있어야 링크가 자동으로 갑니다. 메일이 없으면 초대 링크는 기관 대표 화면에 한 번 보이고, 보호자 동의는 `/ko/admin/guardians`에서 운영자가 직접 확인해 처리합니다

### 운영 화면 (Phase 8)

- 비밀번호 재설정 요청: `/ko/admin/accounts` (이메일 변경 요청도 여기). SMTP를 설정하기 전에는 모든 요청이 여기로 옵니다. 등록된 연락처로 본인을 확인하고 확인 방법을 적은 뒤 링크를 만들어 전달하세요. 운영자 계정은 메일로만 재설정됩니다.
- 기관 심사: `/ko/admin/orgs`에서 서류를 열어 보고 승인·반려합니다. 이미 인증된 기관이 추가로 올린 서류와 이름 변경 요청은 '추가 확인' 탭에 모입니다.

### 운영 화면 (Phase 11)

- 회원 관리 `/ko/admin/users`, 처리 기록 `/ko/admin/audit`.
- 이력서를 읽으려면 서버에 poppler-utils, unzip, tesseract-ocr가 있어야 합니다. devsrv-2에는 이미 있습니다. 새 서버는 `sudo apt install -y poppler-utils unzip tesseract-ocr tesseract-ocr-kor tesseract-ocr-vie`.
- 마감 처리, 마감 임박 알림, 남은 매칭은 10분 작업(`/api/jobs`)이 합니다.

### 2단계 로그인 (Phase 12)

- 운영자는 처음 운영 화면에 들어갈 때 계정 설정으로 이동해 인증 앱을 등록합니다. **복구 코드를 꼭 따로 보관하세요.**
- 휴대폰과 복구 코드를 모두 잃었을 때: `cd ~/apps/chaohan/current && set -a && . ~/apps/chaohan/.env && set +a && npx tsx scripts/reset-2fa.ts 이메일`
- `.env`의 `SESSION_SECRET`을 바꾸면 등록된 인증 앱이 모두 무효가 됩니다. 백업을 다른 서버로 옮길 때도 이 값을 함께 옮기세요.

### 운영 명령
```bash
systemctl --user status chaohan-app chaohan-db
journalctl --user -u chaohan-app -f                       # 로그
systemctl --user restart chaohan-app                      # .env 변경(예: ANTHROPIC_API_KEY) 후
systemctl --user list-timers 'chaohan-*'                  # 백업·점검·AI 타이머
journalctl --user -u chaohan-backup -u chaohan-health -u chaohan-ai -n 50
curl -s localhost:3100/api/health                         # {"ok","db","backupOk","backupAgeHours"}
```
운영자 화면 `/[lang]/admin/system`: DB·디스크·백업·자막/임베딩 대기열·설정 켜짐 여부·최근 오류(같은 오류는 묶어 횟수만 셈, 처음 생길 때와 24시간마다 운영자 알림).

### 백업·복구
운영 DB에는 `pg_dump`가 없어서(내장 PostgreSQL은 initdb·pg_ctl·postgres만 포함) Node 논리 백업을 씁니다. 한 트랜잭션(REPEATABLE READ)에서 모든 테이블을 읽어 gzip JSONL로 저장하고, 마이그레이션 목록과 행 수를 함께 적습니다.
```bash
deploy/devsrv2/backup.sh                                  # 지금 백업 (타이머: 매일 03:30)
cat ~/apps/chaohan/backups/last.json                      # 마지막 결과
deploy/devsrv2/restore.sh ~/apps/chaohan/backups/db-<시각>.jsonl.gz [~/apps/chaohan/backups/data-<시각>]
```
`restore.sh`는 `RESTORE`를 입력해야 진행합니다: 앱 중지 → 지금 DB를 `kbridge_before_<시각>`로 이름만 바꿔 보관 → 새 DB에 마이그레이션 → 백업 넣기(마이그레이션 목록이 같아야 함, 행 수 확인) → (선택) 파일 스냅샷 복원(지금 파일은 옆으로 옮겨 보관) → 앱 시작. 개발 DB에서 백업 → 빈 DB 복원 → 테이블별 내용 비교로 확인했습니다. 서버 밖 사본(다른 디스크·NAS)은 아직 없습니다 — 필요하면 `backups/`를 rsync하세요.

### 상태 점검 (chaohan-health.timer, 5분)
`/api/health`가 두 번 연속 실패하면 앱을 재시작하고 운영자에게 알림(화면·푸시·메일). 백업이 36시간 넘게 성공하지 않았으면 경고만 남깁니다(재시작 안 함). 앱이 멈춰도 알림이 남도록 `scripts/ops-alert.ts`가 DB에 직접 씁니다.

### 로컬 AI 작업 (chaohan-ai.timer, 10분)
- 임베딩: `scripts/embed.ts` — 후보자·공개 공고·어학/대학 과정·유학원 서비스의 글을 multilingual-e5-small(384차원, CPU)로 계산해 DB(`Embedding`)에 저장. 글이 바뀐 것만 다시 계산. 매칭 1차 점수에 의미 유사도 가점(최대 8점, fit 상한 안). 후보자 글에는 이름·연락처·생년월일을 넣지 않습니다. 모델은 처음 실행 때 Hugging Face에서 받습니다.
- 영상 자막: `scripts/transcribe.ts` — 영상을 올리면 작업이 쌓이고, ffmpeg로 소리만 뽑아 로컬 whisper.cpp로 자막(언어 자동 감지). AI 처리에 동의한 후보자는 자막 글만 Claude로 보내 한·베·영 번역·요약(영상·소리는 서버 밖으로 나가지 않음, 요약은 평가하지 않도록 지시). 3번 실패하면 FAILED.
- Whisper 설치(1회): `sudo apt install -y ffmpeg cmake` (sudo는 직접) → `deploy/devsrv2/install-whisper.sh` → `systemctl --user restart chaohan-app`(설정 화면 표시용). 설치 전에는 자막 작업이 대기만 합니다.

### VAPID 키 (웹 푸시, 1회)
개인 키가 화면에 나오지 않게 바로 `.env`에 씁니다:
```bash
cd ~/apps/chaohan/current && node -e 'const k=require("web-push").generateVAPIDKeys();process.stdout.write(`VAPID_PUBLIC_KEY="${k.publicKey}"\nVAPID_PRIVATE_KEY="${k.privateKey}"\nVAPID_SUBJECT="mailto:admin@chaohan.bzcom.vn"\n`)' >> ~/apps/chaohan/.env && systemctl --user restart chaohan-app
```
키를 바꾸면 기존 구독은 모두 무효가 됩니다(사용자가 다시 켜야 함).

### 처음 설치할 때 (기록)
1. `~/apps/chaohan/pg`에 `node_modules/@embedded-postgres/linux-x64/native/` 복사, `initdb -U kbridge -A scram-sha-256`로 `pgdata` 생성
2. `.env` 작성 (env.example), 두 서비스 파일 복사 후 `enable --now`, DB `kbridge` 생성
3. `deploy.sh` 실행 후 `npm run db:seed`(관리자 계정) 한 번
4. devsrv-2 방화벽: `sudo ufw allow from 192.168.100.0/24 to any port 3100 proto tcp`
5. dev-svr-1: `deploy/devsrv2/nginx-chaohan.bzcom.vn.conf` 적용 + `certbot --nginx -d chaohan.bzcom.vn`
6. 맛바오 DNS: A `chaohan` → `123.25.30.53`

로그인 쿠키는 운영 모드에서 `Secure`이므로 HTTPS로만 로그인됩니다.

---

## 대안: Docker (dev-svr-1 등 Docker가 있는 서버)

구성: `docker-compose.yml` = PostgreSQL 17 + pgvector(`db`) → 마이그레이션·관리자·안내 문서 시드(`migrate`, 1회 실행) → 앱(`app`, Next.js standalone).
앱 포트는 `127.0.0.1:${APP_PORT}`에만 열리고, 같은 서버의 리버스 프록시(nginx 등)가 HTTPS로 받아 넘깁니다.

> 이 파일들은 Docker가 없는 개발 서버에서 작성했습니다. 첫 배포 때 빌드가 되는지 확인이 필요합니다.

## 1. 준비
```bash
git clone git@github.com:bslee5336/JobMatching.git && cd JobMatching
cp deploy/env.example deploy/.env   # 값 채우기 (DB 비밀번호, 관리자 계정, ANTHROPIC_API_KEY)
```
`deploy/.env`는 git에 올라가지 않습니다(`.env*`). 키·비밀번호는 서버에서 직접 입력하세요.

## 2. 실행
```bash
docker compose --env-file deploy/.env up -d --build
docker compose --env-file deploy/.env logs -f app
```
업데이트: `git pull` 후 같은 명령. 마이그레이션은 `migrate` 서비스가 매번 `prisma migrate deploy`로 적용합니다(이미 적용된 것은 건너뜀).

## 3. 도메인 (SUBDOMAIN.bzcom.vn)
- DNS A 레코드를 dev-svr-1로 지정
- `deploy/nginx.conf.example`의 `SUBDOMAIN`을 실제 이름으로 바꿔 nginx에 적용, 인증서 발급(예: certbot)
- `/api/chat`은 스트리밍이므로 `proxy_buffering off`가 필요합니다(예시에 포함)
- 운영 모드에서는 세션 쿠키가 `Secure`이므로 반드시 HTTPS로 접속해야 로그인됩니다

## 4. 백업
```bash
docker compose --env-file deploy/.env exec db pg_dump -U kbridge kbridge > backup-$(date +%F).sql
```
