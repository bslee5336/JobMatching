#!/usr/bin/env python3
"""실제 서버로 도는 테스트를 처음부터 끝까지 실행한다.

  npm run test:e2e                전부 (빌드 포함)
  npm run test:e2e -- 11 12       고른 Phase만
  npm run test:e2e -- --no-build  이미 빌드한 .next로

DATABASE_URL이 가리키는 로컬 PostgreSQL에 kb_e2e DB를 새로 만들어 쓰고 끝나면 지운다. 개발 데이터와 .env의 운영 값은 건드리지 않는다.
메일·푸시·Claude는 가짜 서비스가 받는다 — 밖으로 나가는 것은 없다. 필요한 것: PostgreSQL(npm run db:start), openssl, poppler-utils, unzip, tesseract-ocr(kor·vie).
"""
import glob, json, os, re, secrets, shutil, signal, subprocess, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WORK = os.path.join(ROOT, ".data", "e2e")
PORT = 3001
args = sys.argv[1:]
build = "--no-build" not in args
phases = [a for a in args if a.isdigit()] or sorted((re.search(r"(\d+)", os.path.basename(f)).group(1) for f in glob.glob(f"{HERE}/t_phase*.py")), key=int, reverse=True)


def dotenv(key):
    try:
        for l in open(f"{ROOT}/.env"):
            m = re.match(rf'\s*{key}\s*=\s*"?([^"\n]*)"?', l)
            if m:
                return m.group(1)
    except FileNotFoundError:
        pass
    return None


base_url = os.environ.get("E2E_DATABASE_URL") or dotenv("DATABASE_URL") or sys.exit("DATABASE_URL이 없습니다")
u = urllib.parse.urlsplit(base_url)
if u.hostname not in ("localhost", "127.0.0.1", "::1"):
    sys.exit(f"로컬 DB에서만 실행합니다 (지금: {u.hostname})")
db_url = urllib.parse.urlunsplit(u._replace(path="/kb_e2e", query=""))

shutil.rmtree(WORK, ignore_errors=True)
for d in ("mails", "data", "backups"):
    os.makedirs(f"{WORK}/{d}")
open(f"{WORK}/fake.model", "w").close()

env = {
    **{k: v for k, v in os.environ.items() if k in ("PATH", "HOME", "LANG", "USER", "TMPDIR")},
    # dotenv는 이미 있는 값을 덮어쓰지 않으므로, 여기서 정한 값이 .env보다 먼저다. 쓰지 않을 값은 빈 문자열로 막는다
    "DATABASE_URL": db_url, "E2E_DIR": WORK, "E2E_BASE": f"http://localhost:{PORT}", "APP_URL": f"http://localhost:{PORT}",
    "ADMIN_EMAIL": "admin@e2e.test", "ADMIN_PASSWORD": secrets.token_urlsafe(12), "DEMO_PASSWORD": "demo1234!", "SESSION_SECRET": secrets.token_hex(32), "JOBS_SECRET": "test-jobs",
    "ADMIN_2FA": "optional",  # 테스트는 운영자로 여러 번 로그인한다. 필수 설정은 t_phase12가 따로 확인한다
    "DATA_DIR": f"{WORK}/data", "BACKUP_DIR": f"{WORK}/backups", "BILLING_BANK_INFO": "Vietcombank 0000 TEST",
    "SMTP_HOST": "127.0.0.1", "SMTP_PORT": "2526", "SMTP_USER": "", "SMTP_PASS": "", "SMTP_SECURE": "false", "SMTP_FROM": "K-Bridge <noreply@example.com>",
    "ANTHROPIC_API_KEY": "test-mock", "ANTHROPIC_AUTH_TOKEN": "", "ANTHROPIC_BASE_URL": "http://127.0.0.1:4599",
    "DATA_GO_KR_KEY": "", "WORK24_API_KEY": "", "LEADS_RESEARCH": "", "WHISPER_BIN": "", "WHISPER_MODEL": "",
    "NODE_EXTRA_CA_CERTS": f"{WORK}/cert.pem", "VAPID_SUBJECT": "mailto:e2e@example.com",
}
procs = []


def sh(*cmd, quiet=True, **kw):
    r = subprocess.run(cmd, cwd=ROOT, env=env, text=True, capture_output=quiet, **kw)
    if r.returncode:
        sys.exit(f"실패: {' '.join(cmd[:4])}\n{(r.stdout or '')[-1500:]}\n{(r.stderr or '')[-1500:]}")
    return r.stdout


def admin_sql(sql):
    code = 'const {Client}=require("pg");(async()=>{const c=new Client({connectionString:process.argv[1]});await c.connect();await c.query(process.argv[2]);await c.end()})().catch(e=>{console.error(e.message);process.exit(1)})'
    sh("node", "-e", code, urllib.parse.urlunsplit(u._replace(path="/postgres", query="")), sql)


def start(*cmd, log=None):
    out = open(log, "w") if log else subprocess.DEVNULL
    p = subprocess.Popen(cmd, cwd=ROOT, env=env, stdout=out, stderr=subprocess.STDOUT, start_new_session=True)
    procs.append(p)
    return p


def stop_all():
    for p in procs:
        try:
            os.killpg(p.pid, signal.SIGTERM)
            p.wait(10)
        except Exception:
            pass


def port_free(port):
    import socket
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) != 0


busy = [p for p in (PORT, 4599, 4600, 2526) if not port_free(p)]
if busy:
    sys.exit(f"이미 쓰고 있는 포트가 있습니다: {busy}")

failed = []
try:
    print("준비: DB와 데이터", flush=True)
    admin_sql("DROP DATABASE IF EXISTS kb_e2e WITH (FORCE)")
    admin_sql("CREATE DATABASE kb_e2e")
    sh("npx", "prisma", "generate")
    sh("npx", "prisma", "migrate", "deploy")
    for s in ("prisma/seed.ts", "prisma/seed-demo.ts", "prisma/seed-samples.ts", "prisma/seed-knowledge.ts", "e2e/fixture.ts"):
        sh("npx", "tsx", s)
    sh("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-keyout", f"{WORK}/key.pem", "-out", f"{WORK}/cert.pem", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1")
    v = json.loads(sh("npx", "web-push", "generate-vapid-keys", "--json"))
    env.update(VAPID_PUBLIC_KEY=v["publicKey"], VAPID_PRIVATE_KEY=v["privateKey"])
    if build:
        print("빌드", flush=True)
        sh("npx", "next", "build")
    py = sys.executable
    start(py, "e2e/fakes/mock_claude.py", "4599", f"{WORK}/mock_log.json")
    start(py, "e2e/fakes/smtp_sink.py", f"{WORK}/mails")
    start(py, "e2e/fakes/push_sink.py", WORK)
    server_log = f"{WORK}/server.log"
    start("npx", "next", "start", "-p", str(PORT), log=server_log)
    for _ in range(60):
        try:
            urllib.request.urlopen(f"http://localhost:{PORT}/api/health", timeout=2)
            break
        except Exception:
            time.sleep(0.5)
    else:
        sys.exit("서버가 뜨지 않았습니다:\n" + open(server_log).read()[-2000:])

    for n in phases:
        r = subprocess.run([py, f"t_phase{n}.py"], cwd=HERE, env=env, text=True, capture_output=True)
        last = (r.stdout.strip().splitlines() or ["(출력 없음)"])[-1]
        print(f"Phase {n}: {last}", flush=True)
        bad = [l for l in r.stdout.splitlines() if l.startswith("FAIL")]
        if r.returncode:
            failed.append(n)
            print("\n".join(bad) or r.stderr[-1500:], flush=True)
    # 화면은 멀쩡해도 서버가 오류를 남겼으면 실패로 본다
    errors = [l for l in open(server_log).read().splitlines() if re.search(r"Error: Route|unstable value|⨯|Unhandled", l)]
    if errors:
        failed.append("server log")
        print("서버 로그 오류:\n" + "\n".join(errors[:20]))
finally:
    stop_all()
    try:
        admin_sql("DROP DATABASE IF EXISTS kb_e2e WITH (FORCE)")
    except SystemExit as e:
        print(e)
print("모두 통과" if not failed else f"실패: {failed}")
sys.exit(1 if failed else 0)
