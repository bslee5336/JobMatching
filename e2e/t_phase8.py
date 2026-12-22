# Phase 8 E2E: 계정·개인정보, 기관 인증 서류, 채용 관리·후보자 검색·제안, 레벨 테스트
from common import *

reset()
admin = Client(); admin.login(ADMIN_EMAIL, ADMIN_PW)
co = Client(); co.login("demo.company.kr@example.com", PW)
univ = Client(); univ.login("demo.university@example.com", PW)
agency = Client(); agency.login("demo.agency@example.com", PW)
demo = Client(); demo.login("demo.candidate@example.com", PW)
anon = Client()

print("── 계정")
E1 = "cand@e2e8.test"
c1 = signup("CANDIDATE", E1)
U1 = q(f"select id from \"User\" where email='{E1}'")[0]["id"]; P1 = q(f"select id from \"CandidateProfile\" where \"userId\"='{U1}'")[0]["id"]
c1b = Client(); c1b.login(E1, "First-pass1")
s, _, page = c1.get("/vi/account")
check("1 account page lists 2 sessions, one is this device", page.count(">" + A["thisDevice"] + "<") == 1 and 'name="searchable"' not in page and page.count("<li") >= 2)
check("2 anonymous is sent to login", redirected(*[anon.get("/vi/account")[i] for i in (0, 2)]))
F = ('name="current"',)
s, _, p = act(c1, "/vi/account", F, [("current", "wrong"), ("password", "Second-pass2"), ("confirm", "Second-pass2")]); check("3 wrong current password", A["errors"]["current"] in alert(p), alert(p))
s, _, p = act(c1, "/vi/account", F, [("current", "First-pass1"), ("password", "Second-pass2"), ("confirm", "x")]); check("4 mismatch", A["errors"]["mismatch"] in alert(p), alert(p))
s, _, p = act(c1, "/vi/account", F, [("current", "First-pass1"), ("password", "First-pass1"), ("confirm", "First-pass1")]); check("5 same password", A["errors"]["same"] in alert(p), alert(p))
act(c1, "/vi/account", F, [("current", "First-pass1"), ("password", "Second-pass2"), ("confirm", "Second-pass2")])
check("6 changed: other device out, this one stays, notified", redirected(*[c1b.get("/vi/account")[i] for i in (0, 2)]) and 'name="current"' in c1.get("/vi/account")[2] and notif("PASSWORD_CHANGED", [U1]) == 1)
check("7 old password rejected, new works", not can_login(E1, "First-pass1") and can_login(E1, "Second-pass2"))
act(c1, "/vi/account", ("<button", A["endOthers"]))
check("8 sign out other devices", n1(f"select count(*)::int n from \"Session\" where \"userId\"='{U1}'") == 1)

t0 = int(time.time() * 1000) - 1000
s, _, p1 = act(anon, "/vi/forgot", ('name="email"',), [("email", E1)])
s, _, p2 = act(anon, "/vi/forgot", ('name="email"',), [("email", "nobody@e2e8.test")])
check("9 same answer for unknown email", A["forgotDone"] in html.unescape(p1) and re.sub(r"\s+", " ", text(p1)) == re.sub(r"\s+", " ", text(p2)))
tok = token_from_mail(E1, t0)
check("10 mail link; DB has only a hash", bool(tok) and q("select \"tokenHash\" h from \"PasswordReset\"")[0]["h"] != tok and n1('select count(*)::int n from "PasswordReset"') == 1)
s, _, p = act(anon, f"/vi/reset?t={tok}", ('name="t"',), [("password", "Third-pass3"), ("confirm", "Third-pass3")])
check("11 reset works, sessions ended", A["resetDone"] in html.unescape(p) and n1(f"select count(*)::int n from \"Session\" where \"userId\"='{U1}'") == 0 and can_login(E1, "Third-pass3"), alert(p))
check("12 link is single-use", 'name="t"' not in anon.get(f"/vi/reset?t={tok}")[2] and 'name="password"' not in anon.get("/vi/reset?t=bogusbogusbogusbogusbogus")[2])
s, _, page = anon.get(f"/vi/reset?t={tok}"); check("13 reset page sends no referrer", 'name="referrer" content="no-referrer"' in page)
for _ in range(4): act(anon, "/vi/forgot", ('name="email"',), [("email", E1)])
time.sleep(2); check("14 at most 3 requests per account per hour", n1(f"select count(*)::int n from \"PasswordReset\" where \"userId\"='{U1}' and \"usedAt\" is null") == 2, q('select * from "PasswordReset"'))
q('delete from "PasswordReset"')

# 운영자 경로 (메일을 못 보낸 경우와 같은 행)
q(f"insert into \"PasswordReset\" (id,\"userId\",via,\"expiresAt\") values ('e2e8q','{U1}','ADMIN',(now() at time zone 'utc')+interval '1 day')")
check("15 only admin sees the queue", "e2e8q" not in co.get("/vi/admin/accounts")[2] and E1 in admin.get("/vi/admin/accounts")[2])
s, _, p = act(admin, "/vi/admin/accounts", ('value="e2e8q"', 'name="note"'), [("note", "x")]); check("16 needs how the person was verified", A["errors"]["invalid"] in alert(p), alert(p))
s, _, p = act(admin, "/vi/admin/accounts", ('value="e2e8q"', 'name="note"'), [("note", "called the number on file")])
m = re.search(r"/reset\?t=([\w-]+)", html.unescape(p))
check("17 link shown once + member told", bool(m) and "/reset?t=" not in admin.get("/vi/admin/accounts")[2] and notif("RESET_ISSUED", [U1]) == 1)
s, _, p = act(anon, f"/vi/reset?t={m.group(1)}", ('name="t"',), [("password", "Fourth-pass4"), ("confirm", "Fourth-pass4")]); check("18 admin link works", can_login(E1, "Fourth-pass4"))
c1 = Client(); c1.login(E1, "Fourth-pass4")
st, ct, body = raw_get(c1, "/api/account/export"); d = json.loads(body)
check("19 export: own data, no secrets", st == 200 and d["user"]["email"] == E1 and d["candidate"]["id"] == P1 and "scrypt$" not in body and "tokenHash" not in body and "passwordHash" not in body)
check("20 export needs login", raw_get(anon, "/api/account/export")[0] == 404)
for d_ in ("terms", "privacy"):
    s, _, page = anon.get(f"/ko/{d_}"); check(f"21 {d_} public, marked draft", s == 200 and "법무 검토 전" in text(page) and "bzcomvina@gmail.com" in page)

print("── 기관 인증 서류")
ORGX = [("orgNameKo", "E2E8 유학원"), ("country", "VN"), ("region", "Hà Nội"), ("bizRegNo", "0101"), ("agencyLicenseNo", "L-1")]
def signup_org(email, name):
    # role은 라디오라 숨은 값이 아니므로 그대로 보낸다
    return signup("STUDY_AGENCY", email, [(k, name if k == "orgNameKo" else v) for k, v in ORGX])
o1 = signup_org("own@e2e8.test", "E2E8 유학원")
ORG = q("select id from \"Organization\" where \"nameKo\"='E2E8 유학원'")[0]["id"]
def up(c, data=PDF, kind="BIZ_REG", name="erc.pdf", origin=BASE):
    h = {"x-kind": kind, "x-name": urllib.request.quote(name), "content-type": "application/octet-stream"}
    if origin: h["Origin"] = origin
    s, _, b = c._open(urllib.request.Request(BASE + "/api/org-documents", data=data, method="POST", headers=h)); return s, b
check("22 upload guards", [up(o1, origin=None)[0], up(o1, origin="https://evil.test")[0], up(c1)[0], up(anon)[0], up(o1, b"MZ not pdf........")[0], up(o1, kind="WEIRD")[0]] == [403, 403, 403, 403, 415, 400])
RV = ('name="orgId"', f'value="{ORG}"')
s, _, p = act(admin, "/vi/admin/orgs", RV, [("decision", "VERIFIED"), ("note", "")]); check("23 approving without documents asks for a note", VI["admin"]["docsMissing"] in html.unescape(p) and q(f"select \"verifyStatus\" v from \"Organization\" where id='{ORG}'")[0]["v"] == "PENDING")
check("24 upload ok, admins told", up(o1)[0] == 200 and notif("ORG_DOC_NEW") >= 1)
DOC = q(f"select id,file from \"OrgDocument\" where \"orgId\"='{ORG}'")[0]
check("25 file stored 0600", oct(os.stat(f"{DATA}/{DOC['file']}").st_mode)[-3:] == "600")
check("26 only members and admin open it", [raw_get(x, f"/api/org-documents/{DOC['id']}")[0] for x in (o1, admin, co, c1, anon)] == [200, 200, 404, 404, 404] and n1(f"select count(*)::int n from \"AuditLog\" where action='ORG_DOCUMENT_VIEWED' and target='OrgDocument:{DOC['id']}'") == 1)
act(admin, "/vi/admin/orgs", RV, [("decision", "REJECTED"), ("note", "thiếu giấy phép")])
s, _, page = o1.get("/vi/org/verify"); check("27 rejected: reason and resubmit form", "thiếu giấy phép" in alert(page) and 'name="agencyLicenseNo"' in page)
RS = ('name="bizRegNo"',)
s, _, p = act(o1, "/vi/org/verify", RS, [("bizRegNo", "0102"), ("agencyLicenseNo", "L-2")]); check("28 license still missing", O["errors"]["missing"] in alert(p), alert(p))
up(o1, kind="LICENSE", name="lic.pdf")
act(o1, "/vi/org/verify", RS, [("bizRegNo", "0102"), ("agencyLicenseNo", "L-2")])
check("29 resubmitted", q(f"select \"verifyStatus\" v,\"bizRegNo\" b from \"Organization\" where id='{ORG}'")[0] == {"v": "PENDING", "b": "0102"} and notif("ORG_RESUBMITTED") >= 1)
act(admin, "/vi/admin/orgs", RV, [("decision", "VERIFIED"), ("note", "")])
check("30 approve verifies documents", q(f"select \"verifyStatus\" v from \"Organization\" where id='{ORG}'")[0]["v"] == "VERIFIED" and n1(f"select count(*)::int n from \"OrgDocument\" where \"orgId\"='{ORG}' and status='VERIFIED'") == 2)
check("31 verified document cannot be deleted", 'name="bizRegNo"' not in o1.get("/vi/org/verify")[2] and f'value="{DOC["id"]}"' not in o1.get("/vi/org/verify")[2])
up(o1, kind="OFFICE", name="office.pdf"); D3 = q("select id from \"OrgDocument\" where kind='OFFICE'")[0]["id"]
act(admin, "/vi/admin/orgs?status=DOCS", (D3, 'value="REJECTED"'), [("note", "mờ quá")])
check("32 later document reviewed in its own tab", q(f"select status s from \"OrgDocument\" where id='{D3}'")[0]["s"] == "REJECTED" and notif("ORG_DOC_REJECTED") == 1 and D3 not in admin.get("/vi/admin/orgs?status=DOCS")[2])

print("── 후보자 검색·제안")
q(f"update \"CandidateProfile\" set goals='{{JOB_KR}}', skills='{{CNC,E2E8skill}}', \"highestEdu\"='BACHELOR', \"experienceMonths\"=60, \"birthDate\"='1998-01-01', residence='Secretville', phone='0999888777', \"updatedAt\"=(now() at time zone 'utc') where id='{P1}'")
q(f"insert into \"JobPreference\" (\"candidateId\",\"workCountries\",\"jobCategories\") values ('{P1}','{{KR}}','{{MANUFACTURING}}') on conflict do nothing")
q(f"insert into \"LanguageScore\" (id,\"candidateId\",test,level,\"takenAt\") values ('e2e8t','{P1}','TOPIK_II',5,'2026-01-01')")
SR = "/vi/org/candidates?q=e2e8SKILL"
s, _, page = co.get(SR)
check("33 found, blind", P1 in page and not any(x in page for x in ("Nguyễn E Tám", E1, "Secretville", "0999888777", "1998")), text(page)[:300])
check("34 filters", P1 in co.get(SR + "&minTopik=5&country=KR&minEdu=BACHELOR&minExp=60")[2] and P1 not in co.get(SR + "&minTopik=6")[2] and P1 not in co.get(SR + "&country=VN")[2] and P1 not in co.get(SR + "&verified=1")[2])
check("35 not for agencies, candidates or the study side", P1 not in agency.get(SR)[2] and P1 not in c1.get(SR)[2] and P1 not in univ.get(SR)[2])
act(c1, "/vi/account", ('name="on"',)); check("36 opt-out hides at once", P1 not in co.get(SR)[2])
act(c1, "/vi/account", ('name="on"',)); check("37 opt back in", P1 in co.get(SR)[2])
q(f"update \"CandidateProfile\" set \"birthDate\"='2012-01-01' where id='{P1}'"); check("38 minors are not listed", P1 not in co.get(SR)[2]); q(f"update \"CandidateProfile\" set \"birthDate\"='1998-01-01' where id='{P1}'")
IF = ('name="candidateId"', f'value="{P1}"')
s, _, page = co.get(SR); form = co.find_form(page, IF)
q(f"update \"LanguageScore\" set level=null where id='e2e8t'")
s, _, p = post_form(co, SR, form, [("oppId", APP_UNIV), ("message", "hi")]); check("39 someone else's posting refused", H["errors"]["invalid"] in alert(p), alert(p))
q("update \"LanguageScore\" set level=5 where id='e2e8t'")
s, _, p = post_form(co, SR, form, [("oppId", CNC_JOB), ("message", "Mời bạn tham gia E2E8")])
check("40 invited and notified", n1('select count(*)::int n from "Invitation"') == 1 and notif("INVITE_NEW", [U1]) == 1, alert(p))
s, _, p = post_form(co, SR, form, [("oppId", CNC_JOB)]); check("41 not twice", H["errors"]["invited"] in alert(p), alert(p))
s, _, page = c1.get("/vi/my/applications"); check("42 candidate sees the invitation", "Mời bạn tham gia E2E8" in page and f"/vi/opportunities/jobs/{CNC_JOB}" in page)
check("43 org still blind before applying", "Nguyễn E Tám" not in co.get("/vi/org/candidates")[2] + co.get("/vi/org/applications")[2])
s, _, page = c1.get(f"/vi/opportunities/jobs/{CNC_JOB}"); check("44 banner on the posting", "Mời bạn tham gia E2E8" in page)
act(c1, f"/vi/opportunities/jobs/{CNC_JOB}", ('name="consentShare"',), [("consentShare", "on"), ("message", "Xin chào")])
AP = q(f"select id,status from \"Application\" where \"candidateId\"='{P1}'")
check("45 applying accepts it and starts in screening", len(AP) == 1 and AP[0]["status"] == "SCREENING" and q('select status s from "Invitation"')[0]["s"] == "ACCEPTED", AP)
AP = AP[0]["id"]

print("── 메모·평가")
AL = "/vi/org/applications"
act(co, AL, ('name="body"', f'value="{AP}"'), [("body", "E2E8 bí mật <b>x</b>")])
s, _, page = co.get(AL); check("46 note saved and escaped", "E2E8 bí mật &lt;b&gt;" in page)
EF = ('name="skill"', f'value="{AP}"')
act(co, AL, EF, [("skill", "9"), ("communication", "4"), ("fit", "3"), ("recommendation", "YES")]); check("47 out-of-range score ignored", n1('select count(*)::int n from "ApplicantEvaluation"') == 0)
act(co, AL, EF, [("skill", "5"), ("communication", "4"), ("fit", "3"), ("recommendation", "YES")]); act(co, AL, EF, [("skill", "2"), ("communication", "4"), ("fit", "3"), ("recommendation", "HOLD")])
r = q('select skill,recommendation from "ApplicantEvaluation"'); check("48 one evaluation per person, updated", r == [{"skill": 2, "recommendation": "HOLD"}], r)
s, _, page = co.get(AL); f = co.find_form(page, ('name="body"', f'value="{AP}"'))
s, _, up_ = univ.get(AL); uf = univ.find_form(up_, ('name="body"',)); post_form(univ, AL, uf, [("id", AP), ("body", "hack")])
check("49 another org cannot add notes", n1('select count(*)::int n from "ApplicantNote"') == 1)
check("50 candidate never sees them", not any("bí mật" in c1.get(x)[2] for x in ("/vi/my/applications", f"/vi/opportunities/jobs/{CNC_JOB}")) and "bí mật" not in raw_get(c1, "/api/account/export")[2])
check("51 stage filter", AP in co.get(AL + "?stage=SCREENING")[2] and AP not in co.get(AL + "?stage=ACCEPTED")[2] and AP in co.get(AL + "?stage=BAD")[2])
act(co, AL, (q('select id from "ApplicantNote"')[0]["id"],)); check("52 note deleted", n1('select count(*)::int n from "ApplicantNote"') == 0)

print("── 레벨 테스트")
LT = "/vi/level-test"
act(c1, LT, (VI["levelTest"]["start"],))
T = q('select id,items,status from "LevelTest"')[0]
s, _, page = c1.get(LT)
check("53 24 questions, answers not marked", len(T["items"]) == 24 and page.count('type="radio"') == 96 and "correct" not in page.lower().split("</form>")[1][:20000] and "options[0]" not in page)
bank = open(f"{ROOT}/src/lib/leveltest/bank.ts").read()
ans = {}
for lv, sec in enumerate(bank.split("...L(")[1:], 1):
    for k, a in enumerate(re.findall(r'options: \["((?:[^"\\]|\\.)*)"', sec), 1): ans[f"q-L{lv}-{k}"] = a
assert len(ans) == 48
form = c1.find_form(page, ('type="radio"',))
def pick(form, upto):
    out = []
    for lab in re.findall(r"<label.*?</label>", form, re.S):
        n = re.search(r'name="(q-L(\d)-\d)"', lab); v = re.search(r'value="(\d)"', lab).group(1)
        if html.unescape(re.sub(r"<[^>]+>", "", lab)).strip() == ans[n.group(1)] and int(n.group(2)) <= upto: out.append((n.group(1), v))
    return out
picks = pick(form, 3); check("54 answer key matches one option each", len(picks) == 12, len(picks))
s, _, p = post_form(demo, LT, form, picks); check("55 someone else cannot submit it", q('select status from "LevelTest"')[0]["status"] == "IN_PROGRESS")
post_form(c1, LT, form, picks)
r = q('select status,level,correct from "LevelTest"')[0]; check("56 graded level 3", r == {"status": "DONE", "level": 3, "correct": [4, 4, 4, 0, 0, 0]}, r)
post_form(c1, LT, form, pick(form, 6)); check("57 cannot resubmit", q('select level from "LevelTest"')[0]["level"] == 3)
s, _, page = c1.get(LT); check("58 result shown, start hidden", 'data-level="3"' in page and VI["levelTest"]["start"] not in "".join(re.findall(r"<button.*?</button>", page, re.S)))
check("59 saved as reference only", q(f"select level,test from \"LanguageScore\" where test='INTERNAL'") == [{"level": 3, "test": "INTERNAL"}] and VI["levelTest"]["pill"].replace("{n}", "3") in html.unescape(co.get(SR)[2]))
q("delete from \"LanguageScore\" where id='e2e8t'"); check("60 does not satisfy a TOPIK filter", P1 not in co.get(SR + "&minTopik=1")[2] and P1 in co.get(SR)[2])
q("update \"LevelTest\" set \"startedAt\"=\"startedAt\"-interval '8 day'")
act(c1, LT, (VI["levelTest"]["start"],)); r = q('select items from "LevelTest" order by "startedAt" desc'); check("61 retake uses new questions", len(r) == 2 and not set(r[0]["items"]) & set(r[1]["items"]))
form = c1.find_form(c1.get(LT)[2], ('type="radio"',))
q("update \"LevelTest\" set deadline=(now() at time zone 'utc')-interval '2 minute' where status='IN_PROGRESS'"); post_form(c1, LT, form, pick(form, 6))
check("62 late answers are not graded", q('select status,level from "LevelTest" order by "startedAt" desc')[0] == {"status": "EXPIRED", "level": None} and q("select level from \"LanguageScore\" where test='INTERNAL'")[0]["level"] == 3)
check("63 organizations have no access", 'type="radio"' not in co.get(LT)[2])

print("── 탈퇴")
s, _, b = c1._open(urllib.request.Request(BASE + "/api/documents", data=PDF, method="POST", headers={"x-kind": "DIPLOMA", "x-name": "d.pdf", "Origin": BASE}))
F1 = q(f"select file from \"CandidateDocument\" where \"candidateId\"='{P1}'")[0]["file"]
DF = ('name="confirm"', 'name="lang"')
s, _, p = act(c1, "/vi/account", DF, [("password", "nope"), ("confirm", "on")]); check("64 deletion needs the password", A["errors"]["current"] in alert(p) and n1(f"select count(*)::int n from \"CandidateProfile\" where id='{P1}'") == 1, alert(p))
s, _, p = act(c1, "/vi/account", DF, [("password", "Fourth-pass4")]); check("65 and the confirmation box", A["errors"]["confirm"] in alert(p), alert(p))
s, loc, p = act(c1, "/vi/account", DF, [("password", "Fourth-pass4"), ("confirm", "on")])
u = q(f"select email,name,status,\"passwordHash\" h from \"User\" where id='{U1}'")[0]
check("66 anonymized and signed out", s == 303 and loc.endswith("/vi/goodbye") and u == {"email": f"deleted-{U1}@deleted.invalid", "name": "—", "status": "DELETED", "h": ""} and redirected(*[c1.get("/vi/account")[i] for i in (0, 2)]), (s, loc, u))
left = {t: n1(f"select count(*)::int n from \"{t}\" where \"candidateId\"='{P1}'") for t in ("Application", "LanguageScore", "CandidateDocument", "Invitation", "LevelTest", "Match", "JobPreference")}
left["Session"] = n1(f"select count(*)::int n from \"Session\" where \"userId\"='{U1}'"); left["Embedding"] = n1(f"select count(*)::int n from \"Embedding\" where \"entityId\"='{P1}'"); left["consent"] = n1(f"select count(*)::int n from \"Consent\" where \"userId\"='{U1}' and \"revokedAt\" is null")
check("67 no candidate rows left", not any(left.values()), left)
check("68 file gone", not os.path.exists(f"{DATA}/{F1}"))
check("69 org told without the name", notif("CANDIDATE_LEFT", members(KRCO)) >= 1 and co.get(AL)[0] == 200)
check("70 cannot sign in; email free again", not can_login(E1, "Fourth-pass4") and signup("CANDIDATE", E1) is not None)
check("71 admin account cannot be deleted here", 'name="confirm" required' not in admin.get("/vi/account")[2].split(A["delete"])[-1] and 'accent-red-600' not in admin.get("/vi/account")[2])
s, _, page = agency.get("/vi/account"); check("72 owner with open work is blocked", "accent-red-600" not in page and (A["errors"]["orgActive"] in html.unescape(page) or A["errors"]["orgMembers"] in html.unescape(page)))
q(f"insert into \"AgencyService\" (id,\"orgId\",title,levels,scope,\"feeAmount\",\"feeCurrency\",\"consultLangs\",branches,description,\"descLang\",status,\"updatedAt\") values ('e2e8svc','{ORG}','E2E8 svc','{{LANG}}','{{CONSULT}}',1,'VND','{{vi}}','{{}}','x','vi','OPEN',now())")
OF = [r["file"] for r in q(f"select file from \"OrgDocument\" where \"orgId\"='{ORG}'")]
s, loc, p = act(o1, "/vi/account", DF, [("password", "First-pass1"), ("confirm", "on")])
o = q(f"select \"verifyStatus\" v,\"suspendReason\" r from \"Organization\" where id='{ORG}'")[0]
check("73 idle owner leaves: org closed, postings closed, files gone", s == 303 and o == {"v": "SUSPENDED", "r": "CLOSED_BY_OWNER"} and q("select status s from \"AgencyService\" where id='e2e8svc'")[0]["s"] == "CLOSED" and not any(os.path.exists(f"{DATA}/{f}") for f in OF), (s, o))
check("74 closed service is not public", notfound(anon.get("/vi/opportunities/agencies/e2e8svc")[2]))

q(f"insert into \"ChatConversation\" (id,\"userId\",persona,locale,\"updatedAt\",\"expiresAt\") values ('e2e8chat','{CAND_USER if 'CAND_USER' in globals() else q(chr(115)+'elect \"userId\" u from \"CandidateProfile\" where id='+repr(CAND))[0]['u']}','CANDIDATE_ADVISOR','vi',now(),(now() at time zone 'utc')-interval '1 day')")
s, r = jobs(); check("75 jobs purge expired chats", s == 200 and r["purged"] >= 1 and n1("select count(*)::int n from \"ChatConversation\" where id='e2e8chat'") == 0, r)
for l in ("ko", "vi", "en"):
    bad = [x for x in ("/account", "/org/verify", "/org/candidates", "/org/applications", "/dashboard") if co.get(f"/{l}{x}")[0] != 200]
    check(f"76 org pages render in {l}", not bad, bad)
    bad = [x for x in ("/account", "/level-test", "/my/applications", "/profile", "/dashboard") if demo.get(f"/{l}{x}")[0] != 200]
    check(f"77 candidate pages render in {l}", not bad, bad)
reset()
summary()
