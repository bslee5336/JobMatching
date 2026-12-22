# 테스트 공용 도우미. 실행은 e2e/run.py가 한다 (전용 DB·서버·가짜 외부 서비스를 준비하고 환경 변수를 넘겨준다)
import base64, email, email.policy, glob, html, io, json, os, re, shutil, subprocess, sys, time, urllib.request, urllib.error, urllib.parse, uuid, zipfile
from datetime import datetime, timedelta, timezone
from client import Client, text, BASE

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WORK = os.environ["E2E_DIR"]  # 임시 파일 (메일, 업로드, 푸시 기록)
MAILS = os.path.join(WORK, "mails")
FILES = os.path.join(HERE, "files")
ADMIN_EMAIL, ADMIN_PW, PW = os.environ["ADMIN_EMAIL"], os.environ["ADMIN_PASSWORD"], os.environ["DEMO_PASSWORD"]
JOBS_SECRET = os.environ["JOBS_SECRET"]
NODE = shutil.which("node")
VI = json.load(open(f"{ROOT}/src/dictionaries/vi.json"))

# e2e/fixture.ts가 정해 둔 id
CAND = "cmxu8ai3q000nm6mdk2g0zlsj"  # demo.candidate
WORKER = "cmxwxkh1p0008mumdrjrd1qre"  # 송출기관에 위임했던 근로자
KRCO, UNIV, AGENCY = "cmxu8ai200001m6mdmoz27453", "cmxu8ai2o000am6mdfb6wi4w9", "cmxu8ai2h0007m6mdv06waml6"
LABOR = "cmxwxegru0001elmd6f9gne4m"
AGENCY_OWNER = "cmxu8ai2h0006m6mdi44wlvrf"
CNC_JOB, INTERP_JOB = "cmxu8ai34000cm6mdslkn7yb5", "cmxu8ai34000em6md1pw36vtp"
APP_UNIV, ENG = "cmxvqlx2y000dlemd4zs8n5rv", "cmxvqlwe30001lemd0f7bjykh"
SERVICE = "cmxu8ai3c000gm6md1b98rf3x"
PROGRAM_FREE = "cmxu9bu8l003u61md4h2w3hv5"  # 후보자가 아직 지원하지 않은 과정

_res = {"ok": 0, "fail": 0}

def q(sql):
    out = subprocess.run([NODE, os.path.join(HERE, "q.cjs"), sql], cwd=ROOT, capture_output=True, text=True, env={**os.environ, "NODE_PATH": ROOT + "/node_modules"})
    if out.returncode: raise RuntimeError(out.stderr[-500:])
    return json.loads(out.stdout.strip().splitlines()[-1])

def check(name, cond, info=""):
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  -> {str(info)[:500]}"), flush=True)
    _res["ok" if cond else "fail"] += 1

def summary():
    print(f"\n{_res['ok']} passed, {_res['fail']} failed")
    sys.exit(1 if _res["fail"] else 0)

def post_form(c, path, form, fields=()):
    override = {k for k, _ in fields}
    pairs = [(k, v) for k, v in c.hidden(form) if k not in override] + list(fields)
    b = uuid.uuid4().hex
    body = b"".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in pairs) + f"--{b}--\r\n".encode()
    return c._open(urllib.request.Request(BASE + path, data=body, method="POST", headers={"Content-Type": f"multipart/form-data; boundary={b}", "Origin": BASE}))

def notif(kind, user_ids=None):
    w = f"kind='{kind}'" + (f" and \"userId\" in ({','.join(repr(u) for u in user_ids)})" if user_ids else "")
    return int(q(f'select count(*)::int n from "Notification" where {w}')[0]["n"])

def members(org):
    return [r["userId"] for r in q(f"select \"userId\" from \"OrgMember\" where \"orgId\"='{org}'")]

def alert(page):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", "", a)) for a in re.findall(r'role="alert"[^>]*>(.*?)</p>', page, re.S))

def wait(cond, sec=15):
    for _ in range(sec * 2):
        if cond():
            return True
        time.sleep(0.5)
    return False

def notfound(page):
    return "NEXT_HTTP_ERROR_FALLBACK;404" in page

def redirected(s, page):
    return s in (303, 307) or "NEXT_REDIRECT" in page or 'http-equiv="refresh"' in page

def n1(sql):
    return int(q(sql)[0]["n"])

def jobs(secret=JOBS_SECRET, extra=None):
    h = {"x-jobs-secret": secret, **(extra or {})}
    try:
        r = urllib.request.urlopen(urllib.request.Request(BASE + "/api/jobs", data=b"", method="POST", headers=h), timeout=60)
        return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, None

def raw_get(c, path):
    h = {"Cookie": "; ".join(f"{k.name}={k.value}" for k in c.jar)}
    try:
        r = urllib.request.urlopen(urllib.request.Request(BASE + path, headers=h), timeout=30)
        return r.status, r.headers.get("content-type", ""), r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, "", ""

def mails_since(t0, to):
    out = []
    for f in sorted(glob.glob(f"{MAILS}/*.eml")):
        if int(os.path.basename(f)[:-4]) // 1_000_000 < t0:  # 파일 이름은 나노초, t0은 밀리초
            continue
        m = email.message_from_bytes(open(f, "rb").read(), policy=email.policy.default)
        if to in str(m["To"]):
            part = m.get_body(("plain",))
            out.append(part.get_content() if part else "")
    return out

def local_kst(days, hour):
    d = (datetime.now(timezone.utc) + timedelta(hours=9) + timedelta(days=days)).replace(hour=hour, minute=0, second=0, microsecond=0)
    return d.strftime("%Y-%m-%dT%H:%M"), (d - timedelta(hours=9)).replace(tzinfo=timezone.utc)


# ── 가입·로그인·정리 (Phase 8부터 사용)
OURS = "('PASSWORD_CHANGED','RESET_ISSUED','RESET_QUEUE','CANDIDATE_LEFT','ORG_DOC_NEW','ORG_DOC_REJECTED','ORG_RESUBMITTED','INVITE_NEW','INVITE_DECLINED')"
DATA = os.path.join(WORK, "data", "documents")
PDF = b"%PDF-1.4 e2e8 test"
A = VI["account"]; H = VI["hiring"]; O = VI["orgDocs"]

def reset():
    q(f'delete from "Notification" where kind in {OURS}'); q('delete from "RateLimit"')
    us = [r["id"] for r in q("select id from \"User\" where email like '%@e2e8.test' or status='DELETED'")]
    orgs = [r["id"] for r in q("select id from \"Organization\" where \"nameKo\" like 'E2E8%'")]
    for o in orgs: q(f"delete from \"Organization\" where id='{o}'")
    for u in us:
        q(f"delete from \"AuditLog\" where \"actorId\"='{u}'"); q(f"delete from \"User\" where id='{u}'")
    q('delete from "PasswordReset"'); q('delete from "Invitation"'); q('delete from "LevelTest"'); q("delete from \"LanguageScore\" where test='INTERNAL'")
    q('delete from "ApplicantNote"'); q('delete from "ApplicantEvaluation"')

def signup(role, email, extra=()):
    c = Client()
    s, loc, p = c.submit("/vi/signup", ('name="consentPrivacy"',), [("role", role), ("name", "Nguyễn E Tám"), ("email", email), ("password", "First-pass1"), ("consentPrivacy", "on"), ("consentCrossBorder", "on")] + list(extra), drop=("role",))
    assert s == 303, (s, alert(p))
    for ck in c.jar: ck.secure = False
    return c

def act(c, path, must, fields=()):
    s, _, page = c.get(path)
    return post_form(c, path, c.find_form(page, must), fields)

def token_from_mail(to, t0):
    ok = wait(lambda: any("/reset?t=" in m for m in mails_since(t0, to)))
    return re.search(r"/reset\?t=([\w-]+)", [m for m in mails_since(t0, to) if "/reset?t=" in m][-1]).group(1) if ok else None

def can_login(email, pw):
    try: Client().login(email, pw); return True
    except AssertionError: return False

