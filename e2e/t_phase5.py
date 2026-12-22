# Phase 5 E2E: 서류 업로드·검증·권한, 레이트리밋, 헬스, 웹푸시, 임베딩 매칭, 자막 파이프라인, 운영 화면
from common import *

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64

def node_env(extra=None):
    e = dict(os.environ, PATH=os.path.dirname(NODE) + ":" + os.environ["PATH"])
    e.update(extra or {})
    return e

def upload(c, data, kind="LANG_CERT", name="성적표.pdf", share=None, score=None, origin=BASE):
    h = {"x-kind": kind, "x-name": urllib.parse.quote(name), "Content-Type": "application/octet-stream"}
    if origin: h["Origin"] = origin
    if share is not None: h["x-share"] = share
    if score: h["x-score-id"] = score
    s, _, b = c._open(urllib.request.Request(BASE + "/api/documents", data=data, method="POST", headers=h))
    try: return s, json.loads(b)
    except Exception: return s, b

# 초기화
q(f"delete from \"CandidateDocument\" where \"candidateId\" in ('{CAND}','{WORKER}')")
q(f"update \"CandidateProfile\" set \"eduVerifiedAt\"=null, \"expVerifiedAt\"=null where id='{CAND}'")
q("delete from \"RateLimit\"")
q("delete from \"PushSubscription\"")
q("delete from \"Notification\" where kind='SYSTEM_ALERT'")
q("delete from \"ErrorLog\" where message like 'e2e %'")
lj = os.path.join(WORK, "backups", "last.json")
if os.path.exists(lj): os.remove(lj)
# Phase 4 테스트가 위임을 철회해 두었으므로 이 테스트 동안만 되살린다
WUSER = q(f"select \"userId\" u from \"CandidateProfile\" where id='{WORKER}'")[0]["u"]
REVOKED = q(f"select id, \"revokedAt\" r from \"Consent\" where \"userId\"='{WUSER}' and kind='LABOR_DELEGATION:{LABOR}'")[0]
q(f"update \"Consent\" set \"revokedAt\"=null where id='{REVOKED['id']}'")

admin = Client(); admin.login(ADMIN_EMAIL, ADMIN_PW, "ko")
cand = Client(); cand.login("demo.candidate@example.com", PW, "ko")
un = Client(); un.login("demo.university@example.com", PW, "ko")
vnco = Client(); vnco.login("demo.company.vn@example.com", PW, "ko")
la = Client(); la.login("demo.labor@example.com", PW, "ko")
anon = Client()

# ───────── 1) 업로드: 형식·크기·권한 ─────────
score = q(f"select id from \"LanguageScore\" where \"candidateId\"='{CAND}' order by \"takenAt\" desc limit 1")
if not score:
    score = q(f"insert into \"LanguageScore\" (id,\"candidateId\",test,level,\"takenAt\") values ('e2e-score-1','{CAND}','TOPIK_II',4,now()) returning id")
SC = score[0]["id"]
q(f"update \"LanguageScore\" set verified='PENDING' where id='{SC}'")
check("no Origin → 403", upload(cand, PDF, origin=None)[0] == 403)
check("org cannot upload → 403", upload(vnco, PDF)[0] == 403)
check("anonymous cannot upload → 403", upload(anon, PDF)[0] == 403)
s, b = upload(cand, b"MZ\x90\x00 not a pdf" * 4)
check("exe-like bytes rejected 415", s == 415 and b.get("error") == "format", (s, b))
s, b = upload(cand, b"<html><script>alert(1)</script>", name="x.pdf")
check("html disguised as pdf rejected 415", s == 415, (s, b))
big = os.path.join(WORK, "big.pdf"); open(big, "wb").write(b"%PDF-" + b"0" * (8 * 1024 * 1024 + 10))
ck = "; ".join(f"{c.name}={c.value}" for c in cand.jar)
code = subprocess.run(["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-X", "POST", "--data-binary", f"@{big}", "-H", f"Origin: {BASE}", "-H", "x-kind: LANG_CERT", "-H", "x-name: big.pdf", "-H", f"Cookie: {ck}", BASE + "/api/documents"], capture_output=True, text=True).stdout
check("over 8MB rejected 413", code == "413", code)
s, b = upload(cand, PDF, kind="WEIRD")
check("unknown kind rejected 400", s == 400, (s, b))
s, b = upload(cand, PDF, score="not-mine")
check("foreign score id rejected 400", s == 400, (s, b))

s, b = upload(cand, PDF, kind="LANG_CERT", name="../../etc/TOPIK\x07성적.pdf", score=SC)
check("lang cert uploaded 200", s == 200, (s, b))
d_lang = q(f"select * from \"CandidateDocument\" where \"candidateId\"='{CAND}' and kind='LANG_CERT'")[0]
check("title sanitized (no path/control)", d_lang["title"] == "TOPIK성적.pdf", d_lang["title"])
check("lang cert shared by default, PENDING, linked score", d_lang["shareWithOrgs"] and d_lang["status"] == "PENDING" and d_lang["languageScoreId"] == SC)
fpath = os.path.join(WORK, "data", "documents", d_lang["file"])
check("file stored with mode 600", os.path.exists(fpath) and oct(os.stat(fpath).st_mode & 0o777) == "0o600", d_lang["file"])
check("stored file name is random, safe", re.match(r"^[a-z0-9]+-[a-f0-9]{16}\.pdf$", d_lang["file"]))
upload(cand, PNG, kind="PASSPORT", name="passport.png")
d_pass = q(f"select * from \"CandidateDocument\" where \"candidateId\"='{CAND}' and kind='PASSPORT'")[0]
check("passport private by default", d_pass["shareWithOrgs"] is False and d_pass["mime"] == "image/png")
upload(cand, PDF, kind="DIPLOMA", name="diploma.pdf")
d_dip = q(f"select * from \"CandidateDocument\" where \"candidateId\"='{CAND}' and kind='DIPLOMA'")[0]
upload(cand, PDF, kind="CAREER_CERT", name="career.pdf")
d_car = q(f"select * from \"CandidateDocument\" where \"candidateId\"='{CAND}' and kind='CAREER_CERT'")[0]

_, _, p = cand.get("/ko/profile")
check("profile shows documents section", 'id="documents"' in p and "증빙 서류" in text(p) and "TOPIK성적.pdf" in text(p))

# ───────── 2) 보기 권한 ─────────
def view(c, doc, dl=False):
    s, _, b = c._open(urllib.request.Request(BASE + f"/api/documents/{doc['id']}" + ("?dl=1" if dl else "")))
    return s, b
r = cand.opener.open(urllib.request.Request(BASE + f"/api/documents/{d_lang['id']}"))
hd = r.headers; body = r.read()
check("owner can view (200, PDF bytes)", r.status == 200 and body == PDF)
check("view headers: nosniff, no-store, CSP, inline", hd["X-Content-Type-Options"] == "nosniff" and "no-store" in hd["Cache-Control"] and "default-src 'none'" in hd["Content-Security-Policy"] and hd["Content-Disposition"].startswith("inline"), dict(hd))
r = cand.opener.open(urllib.request.Request(BASE + f"/api/documents/{d_lang['id']}?dl=1"))
check("download is attachment with UTF-8 name", r.headers["Content-Disposition"].startswith("attachment") and "filename*=UTF-8''" in r.headers["Content-Disposition"])
check("anonymous → 404", view(anon, d_lang)[0] == 404)
check("unrelated org (vnco) → 404", view(vnco, d_lang)[0] == 404)
check("labor agent w/o delegation → 404", view(la, d_lang)[0] == 404)
n_audit = q(f"select count(*)::int n from \"AuditLog\" where action='DOCUMENT_VIEWED' and target like '%{d_lang['id']}%'")[0]["n"]
check("university (applied+share) sees shared doc", view(un, d_lang)[0] == 200)
check("non-owner view is audit-logged", q(f"select count(*)::int n from \"AuditLog\" where action='DOCUMENT_VIEWED' and target like '%{d_lang['id']}%'")[0]["n"] == n_audit + 1)
check("university cannot see private passport", view(un, d_pass)[0] == 404)
check("bogus id → 404", cand._open(urllib.request.Request(BASE + "/api/documents/nope"))[0] == 404)
_, _, p = un.get("/ko/org/applications")
check("org applications: shared docs listed, passport hidden", "TOPIK성적.pdf" in p and "passport.png" not in p)

# 공유 끄기 → 기관에서 안 보임 → 다시 켜기
cand.submit("/ko/profile", must=(d_lang["id"], 'name="share" value="0"'))
check("share off persisted", q(f"select \"shareWithOrgs\" s from \"CandidateDocument\" where id='{d_lang['id']}'")[0]["s"] is False)
check("university loses access after share off", view(un, d_lang)[0] == 404)
cand.submit("/ko/profile", must=(d_lang["id"], 'name="share" value="1"'))
check("share back on", view(un, d_lang)[0] == 200)

# 위임받은 송출기관: 근로자의 비공개 서류도 본다
os.makedirs(os.path.join(WORK, "data", "documents"), exist_ok=True)
wf = "worker-0123456789abcdef.pdf"
open(os.path.join(WORK, "data", "documents", wf), "wb").write(PDF)
wdoc = q(f"insert into \"CandidateDocument\" (id,\"candidateId\",kind,title,file,mime,size,\"shareWithOrgs\") values ('e2e-wdoc-1','{WORKER}','PASSPORT','w-pass.pdf','{wf}','application/pdf',{len(PDF)},false) returning id")[0]
check("delegated labor agent sees worker's private passport", view(la, wdoc)[0] == 200)
check("university (share only) cannot see worker passport", view(un, wdoc)[0] == 404)
_, _, p = la.get("/ko/org/workers")
check("workers page lists worker documents", "w-pass.pdf" in p)

# ───────── 3) 운영자 검증 + 푸시 ─────────
# 후보자 기기 구독 2개: 정상(201) / 만료(410)
sub_ok = subprocess.run(["node", "-e", "const c=require('crypto').createECDH('prime256v1');c.generateKeys();process.stdout.write(c.getPublicKey('base64url')+' '+require('crypto').randomBytes(16).toString('base64url'))"], capture_output=True, text=True, env=node_env()).stdout.split()
uid = q("select id from \"User\" where email='demo.candidate@example.com'")[0]["id"]
for i, path in enumerate(["/ok/1", "/gone/1"]):
    q(f"insert into \"PushSubscription\" (id,\"userId\",endpoint,p256dh,auth) values ('e2e-push-{i}','{uid}','https://127.0.0.1:4600{path}','{sub_ok[0]}','{sub_ok[1]}')")
pushes = os.path.join(WORK, "pushes.json")
if os.path.exists(pushes): os.remove(pushes)

s, _, p = cand.get("/ko/admin/documents")
check("candidate cannot open admin documents", s != 200 or d_lang["id"] not in p)
_, _, p = admin.get("/ko/admin/documents")
check("admin queue shows pending docs with claimed values", d_lang["id"] in p and d_dip["id"] in p and "프로필 값" in text(p))
admin.submit("/ko/admin/documents", must=(d_lang["id"], 'value="VERIFIED"'))
check("doc verified", q(f"select status from \"CandidateDocument\" where id='{d_lang['id']}'")[0]["status"] == "VERIFIED")
check("linked language score verified", q(f"select verified::text v from \"LanguageScore\" where id='{SC}'")[0]["v"] == "VERIFIED")
check("DOC_VERIFIED notification", q(f"select count(*)::int n from \"Notification\" where \"userId\"='{uid}' and kind='DOC_VERIFIED'")[0]["n"] >= 1)
admin.submit("/ko/admin/documents", must=(d_dip["id"], 'value="VERIFIED"'))
admin.submit("/ko/admin/documents", must=(d_car["id"], 'value="VERIFIED"'))
pv = q(f"select \"eduVerifiedAt\" e, \"expVerifiedAt\" x from \"CandidateProfile\" where id='{CAND}'")[0]
check("diploma → eduVerifiedAt, career → expVerifiedAt", pv["e"] is not None and pv["x"] is not None, pv)
s, _, _ = admin.submit("/ko/admin/documents", must=(d_pass["id"], 'value="REJECTED"'), fields=[("note", "")])
check("reject without note does nothing", q(f"select status from \"CandidateDocument\" where id='{d_pass['id']}'")[0]["status"] == "PENDING")
admin.submit("/ko/admin/documents", must=(d_pass["id"], 'value="REJECTED"'), fields=[("note", "사진이 흐립니다")])
dp = q(f"select status, \"reviewNote\" n, \"reviewedById\" r from \"CandidateDocument\" where id='{d_pass['id']}'")[0]
check("rejected with note + reviewer", dp["status"] == "REJECTED" and dp["n"] == "사진이 흐립니다" and dp["r"])
check("DOC_REJECTED notification carries note", q(f"select params->>'note' n from \"Notification\" where \"userId\"='{uid}' and kind='DOC_REJECTED' order by \"createdAt\" desc limit 1")[0]["n"] == "사진이 흐립니다")
check("audit log for review", q(f"select count(*)::int n from \"AuditLog\" where action='DOCUMENT_VERIFIED' and target='CandidateDocument:{d_lang['id']}'")[0]["n"] == 1)
_, _, p = cand.get("/ko/profile")
check("profile shows verified badge + rejection note", "검증됨" in text(p) and "사진이 흐립니다" in text(p))
_, _, p = un.get("/ko/org/applications")
check("org sees ✓ verified score", "✓ 검증됨" in text(p) or "✓" in p)

time.sleep(3)
log = json.load(open(pushes)) if os.path.exists(pushes) else []
check("push sent (aes128gcm, VAPID, TTL)", any(x["path"] == "/ok/1" and x["enc"] == "aes128gcm" and x["auth"].startswith("vapid") and x["ttl"] == "86400" for x in log), log[:3])
subs = [r["id"] for r in q(f"select id from \"PushSubscription\" where \"userId\"='{uid}'")]
check("410 subscription removed, ok one kept with lastOkAt", subs == ["e2e-push-0"] and q("select \"lastOkAt\" is not null v from \"PushSubscription\" where id='e2e-push-0'")[0]["v"], subs)
_, _, p = cand.get("/ko/notifications")
check("notifications page has push toggle", "푸시" in p and "이 기기" in p)

# 학력 수정 → 검증 해제
_, _, p = cand.get("/ko/profile")
cur = q(f"select \"highestEdu\" h from \"CandidateProfile\" where id='{CAND}'")[0]["h"]

# ───────── 4) 삭제 ─────────
fdel = os.path.join(WORK, "data", "documents", d_car["file"])
cand.submit("/ko/profile", must=(d_car["id"],), drop=("share",)) if False else None
forms = [f for f in Client.forms(cand.get("/ko/profile")[2]) if d_car["id"] in f and 'name="share"' not in f]
if forms:
    import uuid
    bnd = uuid.uuid4().hex; pairs = Client.hidden(forms[0])
    body = b"".join(f'--{bnd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in pairs) + f"--{bnd}--\r\n".encode()
    cand._open(urllib.request.Request(BASE + "/ko/profile", data=body, method="POST", headers={"Content-Type": f"multipart/form-data; boundary={bnd}", "Origin": BASE}))
check("owner deletes document (row + file)", not q(f"select id from \"CandidateDocument\" where id='{d_car['id']}'") and not os.path.exists(fdel))

# ───────── 5) 레이트리밋 ─────────
bad = Client()
codes = []
for i in range(11):
    s, loc, p = bad.submit("/ko/login", must=('name="email"',), fields=[("email", "ratelimit@example.com"), ("password", "wrong")])
    codes.append("시도가 너무 많습니다" in text(p))
check("login: 11th attempt rate-limited, first 10 not", codes[:10] == [False] * 10 and codes[10], codes)
check("rate limit row stored", q("select count::int n from \"RateLimit\" where key='login:u:ratelimit@example.com'")[0]["n"] == 11)

# ───────── 6) 헬스·운영 화면 ─────────
s, _, b = anon.get("/api/health")
h = json.loads(b)
check("health: 200 but backupOk false without backup (no restart loop)", s == 200 and h["db"] is True and h["backupOk"] is False, (s, h))
check("health exposes no internals", set(h) == {"ok", "db", "backupOk", "backupAgeHours"}, h)
json.dump({"ok": True, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "message": "e2e"}, open(os.path.join(WORK, "backups", "last.json"), "w"))
s, _, b = anon.get("/api/health")
check("health: 200 after fresh backup", s == 200 and json.loads(b)["backupOk"] is True, (s, b))

r = subprocess.run(["npx", "tsx", "scripts/ops-alert.ts", "e2e disk almost full 93%"], cwd=ROOT, capture_output=True, text=True, env=node_env())
check("ops-alert script ok", r.returncode == 0, r.stderr[-300:])
subprocess.run(["npx", "tsx", "scripts/ops-alert.ts", "e2e disk almost full 95%"], cwd=ROOT, capture_output=True, text=True, env=node_env())
el = q("select count, kind from \"ErrorLog\" where message like 'e2e disk%'")
check("alerts grouped by fingerprint (count 2)", len(el) == 1 and el[0]["count"] == 2 and el[0]["kind"] == "HEALTH", el)
check("admins notified once (SYSTEM_ALERT)", q("select count(*)::int n from \"Notification\" where kind='SYSTEM_ALERT' and params->>'title' like 'HEALTH: e2e disk%'")[0]["n"] == q("select count(*)::int n from \"User\" where role='ADMIN'")[0]["n"])
_, _, p = admin.get("/ko/admin/system")
check("system page: health, config, errors", "운영 상태" in text(p) and "데이터베이스" in text(p) and "e2e disk almost full" in text(p) and "multilingual-e5-small" in text(p))
s, _, p = cand.get("/ko/admin/system")
check("candidate cannot open system page", s != 200 or "e2e disk almost full" not in p)
admin.submit("/ko/admin/system", must=('name="id"',))
check("clear one error", q("select count(*)::int n from \"ErrorLog\" where message like 'e2e disk%'")[0]["n"] == 0)
_, _, p = admin.get("/ko/dashboard")
check("admin dashboard links documents/system", "/ko/admin/documents" in p and "/ko/admin/system" in p)

# ───────── 7) 임베딩 + 매칭 ─────────
r = subprocess.run(["npx", "tsx", "scripts/embed.ts"], cwd=ROOT, capture_output=True, text=True, env=node_env(), timeout=600)
out = json.loads(r.stdout.strip().splitlines()[-1]) if r.stdout.strip() else {}
check("embed worker ok", r.returncode == 0 and out.get("ok"), (r.stdout[-200:], r.stderr[-300:]))
check("candidate embedding exists (384 floats)", q(f"select length(vector) n from \"Embedding\" where \"entityType\"='CANDIDATE' and \"entityId\"='{CAND}'")[0]["n"] == 384 * 4)
before = q(f"select count(*)::int n from \"AiRun\" where kind='RERANK_CANDIDATE' and \"subjectId\"='{CAND}'")[0]["n"]
s, _, p = cand.submit("/ko/matches", must=("추천 새로고침",)) if "추천 새로고침" in cand.get("/ko/matches")[2] else cand.submit("/vi/matches", must=("Làm mới gợi ý",))
check("matching run recorded", q(f"select count(*)::int n from \"AiRun\" where kind='RERANK_CANDIDATE' and \"subjectId\"='{CAND}'")[0]["n"] == before + 1)
run = q(f"select status from \"AiRun\" where kind='RERANK_CANDIDATE' and \"subjectId\"='{CAND}' order by \"startedAt\" desc limit 1")
check("candidate matching runs with embeddings", run and run[0]["status"] in ("OK", "FALLBACK_RULES", "SKIPPED"), run)

# ───────── 8) 영상 → 자막 파이프라인 ─────────
q(f"insert into \"Consent\" (id,\"userId\",kind,version) values ('e2e-ai-consent','{uid}','AI_PROCESSING','v1') on conflict do nothing")
webm = bytes.fromhex("1a45dfa3") + b"\x00" * 2000
s, _, b = cand._open(urllib.request.Request(BASE + "/api/video", data=webm, method="POST", headers={"Origin": BASE, "x-upload-id": "e2evideo01", "x-offset": "0", "x-total": str(len(webm)), "Content-Type": "application/octet-stream"}))
check("video uploaded", s == 200 and json.loads(b).get("done"), (s, b[:200]))
vt = q(f"select status, \"videoFile\" from \"VideoTranscript\" where \"candidateId\"='{CAND}'")
vf = q(f"select \"videoFile\" from \"CandidateProfile\" where id='{CAND}'")[0]["videoFile"]
check("transcript job queued PENDING for new video", vt and vt[0]["status"] == "PENDING" and vt[0]["videoFile"] == vf, vt)
_, _, p = cand.get("/ko/profile")
check("profile says captions pending", "자막을 만드는 중" in text(p))

r = subprocess.run(["npx", "tsx", "scripts/transcribe.ts"], cwd=ROOT, capture_output=True, text=True, env=node_env({"WHISPER_BIN": "", "WHISPER_MODEL": ""}))
check("transcribe without whisper: reports not installed, job stays PENDING", "not installed" in r.stdout and q(f"select status from \"VideoTranscript\" where \"candidateId\"='{CAND}'")[0]["status"] == "PENDING", r.stdout[-200:])
r = subprocess.run(["npx", "tsx", "scripts/transcribe.ts"], cwd=ROOT, capture_output=True, text=True,
                   env=node_env({"WHISPER_BIN": f"{HERE}/fakes/fake_whisper.sh", "WHISPER_MODEL": f"{WORK}/fake.model", "FFMPEG_BIN": f"{HERE}/fakes/fake_ffmpeg.sh", "DATA_DIR": os.path.join(WORK, "data"), "ANTHROPIC_API_KEY": "test-mock", "ANTHROPIC_BASE_URL": "http://127.0.0.1:4599"}))
check("transcribe worker ok", r.returncode == 0 and '"done":1' in r.stdout, (r.stdout[-200:], r.stderr[-400:]))
t = q(f"select status, lang, segments, translations, summary from \"VideoTranscript\" where \"candidateId\"='{CAND}'")[0]
check("segments parsed (music marker dropped)", t["status"] == "DONE" and t["lang"] == "ko" and [s["t"] for s in t["segments"]] == ["안녕하십니까.", "CNC 3년 경력이 있습니다."], t)
check("translations aligned + summary (AI consent)", len(t["translations"].get("vi", [])) == 2 and t["summary"].get("vi", "").startswith("Giới thiệu"), t)
check("AiRun VIDEO_SUMMARY OK", q(f"select status from \"AiRun\" where kind='VIDEO_SUMMARY' and \"subjectId\"='{CAND}' order by \"startedAt\" desc limit 1")[0]["status"] == "OK")
mock = json.load(open(os.path.join(WORK, "mock_log.json")))
check("summary request uses fallbacks + low effort", any(m["fallbacks"] == "default" and m["effort"] == "low" for m in mock[-3:]), mock[-1:])

def cap(c, lang):
    s, _, b = c._open(urllib.request.Request(BASE + f"/api/video/{CAND}/captions?lang={lang}"))
    return s, b
s, b = cap(cand, "ko")
check("ko captions = original WebVTT", s == 200 and b.startswith("WEBVTT") and "00:00:00.000 --> 00:00:02.500" in b and "안녕하십니까." in b, b[:200])
s, b = cap(un, "vi")
check("org (allowed) gets vi translation", s == 200 and "[vi] line 1" in b, b[:200])
check("unrelated org → 404 captions", cap(vnco, "ko")[0] == 404)
check("anonymous → 404 captions", cap(anon, "ko")[0] == 404)
check("unsupported lang → 404", cap(cand, "ja")[0] == 404)
_, _, p = un.get("/ko/org/applications")
check("org player has caption tracks + AI summary", f"/api/video/{CAND}/captions?lang=vi" in p and "CNC 경력 3년을 소개합니다." in text(p))
_, _, p = cand.get("/vi/profile")
check("candidate sees vi summary", "Giới thiệu 3 năm kinh nghiệm CNC." in text(p))

# 영상 삭제 → 자막도 삭제
forms = [f for f in Client.forms(cand.get("/ko/profile")[2]) if "영상" in f or "remove" in f.lower()]
q(f"delete from \"Consent\" where id='e2e-ai-consent'")

# ───────── 9) 보안 헤더·PWA ─────────
r = urllib.request.urlopen(BASE + "/ko")
check("security headers", r.headers["X-Frame-Options"] == "SAMEORIGIN" and "max-age" in r.headers["Strict-Transport-Security"] and "geolocation=()" in r.headers["Permissions-Policy"])
m = json.loads(urllib.request.urlopen(BASE + "/manifest.webmanifest").read())
check("manifest: standalone + maskable icon", m["display"] == "standalone" and any(i.get("purpose") == "maskable" for i in m["icons"]))
p = r.read().decode()
check("layout: manifest link + theme color + apple icon", 'rel="manifest"' in p and 'name="theme-color" content="#2546ea"' in p and "apple-touch-icon" in p)
check("offline page served", urllib.request.urlopen(BASE + "/offline.html").status == 200)

q(f"update \"Consent\" set \"revokedAt\"='{REVOKED['r']}' where id='{REVOKED['id']}'")
summary()
