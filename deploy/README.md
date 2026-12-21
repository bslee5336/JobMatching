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
| `~/apps/chaohan/data/videos` | 영상 자기소개 파일 (`.env`의 `DATA_DIR`, 릴리스와 따로 보관 — 백업 대상) |
| `~/.config/systemd/user/chaohan-{db,app}.service` | 서비스 (원본: `deploy/devsrv2/`, linger로 재부팅 후 자동 시작) |

### 재배포
커밋한 뒤 devsrv-2에서:
```bash
deploy/devsrv2/deploy.sh          # HEAD 배포 (다른 커밋·태그: deploy.sh <ref>)
```
새 릴리스 빌드 → `prisma migrate deploy` → 안내 문서 갱신 → 전환 → 재시작 → `/vi` 응답 확인. 실패하면 이전 릴리스로 자동 복구합니다(DB 마이그레이션은 되돌리지 않음). 커밋 안 된 변경은 배포되지 않습니다.

### 운영 명령
```bash
systemctl --user status chaohan-app chaohan-db
journalctl --user -u chaohan-app -f                       # 로그
systemctl --user restart chaohan-app                      # .env 변경(예: ANTHROPIC_API_KEY) 후
~/apps/chaohan/pg/bin/pg_dump -h 127.0.0.1 -p 54330 -U kbridge kbridge > backup-$(date +%F).sql   # 백업 (비밀번호: .env의 DATABASE_URL)
tar czf videos-$(date +%F).tgz -C ~/apps/chaohan data           # 영상 파일 백업
```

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
