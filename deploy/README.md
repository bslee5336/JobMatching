# 운영 배포 — dev-svr-1 (Docker)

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
