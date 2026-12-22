# Phase 11: 이력서 즉시 매칭(양방향), 마감일, 회원 관리·처리 기록, 이력서·CSV, 소식·홈
from common import *
CV = VI["cv"]; NK = "('MATCH_NEW','MATCH_ORG_NEW','OPP_CLOSED','BOOKMARK_CLOSING')"
utc = "(now() at time zone 'utc')"
def wipe():
    reset(); q(f'delete from "Notification" where kind in {NK}'); q('delete from "MatchQueue"'); q("delete from \"JobPosting\" where title like 'E2E11%'"); q("delete from \"ExternalLead\" where \"externalId\" like 'e2e11%'"); q('delete from "Bookmark"')
wipe()
PLAN = q(f"select plan,\"planUntil\"::text u from \"Organization\" where id='{KRCO}'")[0]
admin = Client(); admin.login(ADMIN_EMAIL, ADMIN_PW); co = Client(); co.login("demo.company.kr@example.com", PW); cand = Client(); cand.login("demo.candidate@example.com", PW); anon = Client()
KR = members(KRCO)
cols = [r["column_name"] for r in q("select column_name from information_schema.columns where table_name='JobPosting' order by ordinal_position")]
def clone(i, title, status="OPEN", closes="null"):
    m = {"id": f"'{i}'", "title": f"'{title}'", "status": f"'{status}'", "closesAt": closes, "publishedAt": utc, "createdAt": utc, "minTopik": "null", "minEdu": "'HIGH_SCHOOL'", "minExperienceMonths": "24", "category": "'MANUFACTURING'"}
    q(f"insert into \"JobPosting\" ({','.join(chr(34)+c+chr(34) for c in cols)}) select {','.join(m.get(c, chr(34)+c+chr(34)) for c in cols)} from \"JobPosting\" where id='{CNC_JOB}'")
clone("e2e11job", "E2E11 Vận hành máy CNC")
def cvup(c, data, name="cv.pdf", origin=BASE):
    s, _, b = c._open(urllib.request.Request(BASE + "/api/cv", data=data, method="POST", headers={"x-name": urllib.request.quote(name), **({"Origin": origin} if origin else {})})); return s, (json.loads(b) if b.startswith("{") else b)
def docx(body, bomb=False):
    b = io.BytesIO(); z = zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED)
    z.writestr("word/document.xml", "<w:document>" + ("A" * 60_000_000 if bomb else "".join(f"<w:p><w:r><w:t>{l}</w:t></w:r></w:p>" for l in body.split("\n"))) + "</w:document>"); z.close(); return b.getvalue()
PDFCV = open(f"{FILES}/cv.pdf", "rb").read()
print("── 이력서 → 구직자 매칭")
E1 = "cv@e2e8.test"; c1 = signup("CANDIDATE", E1); U1 = q(f"select id from \"User\" where email='{E1}'")[0]["id"]; P1 = q(f"select id from \"CandidateProfile\" where \"userId\"='{U1}'")[0]["id"]
check("1 guards", [cvup(anon, PDFCV)[0], cvup(co, PDFCV)[0], cvup(c1, PDFCV, origin=None)[0], cvup(c1, PDFCV, origin="https://evil.test")[0], cvup(c1, b"MZ exe" * 50)[0], cvup(c1, b"%PDF-1.4 broken")[0], cvup(c1, open(f"{FILES}/scan.pdf", "rb").read())[0]] == [403, 403, 403, 403, 415, 415, 422])
t = time.time(); s, b = cvup(c1, docx("", True), "bomb.docx"); check("2 zip bomb refused quickly", s == 415 and time.time() - t < 16, (s, time.time() - t))
s, b = cvup(c1, PDFCV, "CV Tám.pdf"); p = q(f"select \"cvText\" t,skills,\"highestEdu\" e,\"experienceMonths\" x,goals from \"CandidateProfile\" where id='{P1}'")[0]
check("3 read without AI consent: rules, blanks filled", s == 200 and b["source"] == "RULES" and p["e"] == "COLLEGE" and p["x"] == 36 and "CNC" in p["skills"] and p["goals"] == ["JOB_KR"], (s, b))
check("4 stored text has no personal details", not any(x in p["t"] for x in ("Tám", "1998", "0912", "tam.secret", "Bí Mật")) and "AutoCAD" in p["t"], p["t"][:200])
MF = ("<form",)
def refresh(c):
    s, _, page = c.get("/vi/matches"); return post_form(c, "/vi/matches", c.find_form(page, (VI["match"]["refresh"],)))
refresh(c1); s, _, page = c1.get("/vi/matches"); check("5 matches include the job right away", "E2E11 Vận hành máy CNC" in page and n1(f"select count(*)::int n from \"Match\" where direction='TO_CANDIDATE' and \"candidateId\"='{P1}' and \"oppId\"='e2e11job'") == 1)
print("── 회사 쪽 매칭")
ok = wait(lambda: n1(f"select count(*)::int n from \"Match\" where direction='TO_ORG' and \"candidateId\"='{P1}' and \"oppId\"='e2e11job'") == 1, 30)
check("6 the company's list gets the new candidate without anyone pressing refresh", ok)
check("7 company notified", wait(lambda: n1(f"select count(*)::int n from \"Notification\" where kind='MATCH_ORG_NEW' and link like '%e2e11job%' and \"userId\"='{KR[0]}'") == 1, 15))
s, _, page = co.get("/vi/org/opportunities/e2e11job/matches"); check("8 still blind", s == 200 and not any(x in page for x in ("Tám", E1, "0912 345", "0912345")), (s, [page[max(0, page.find(x) - 80):page.find(x) + 60] for x in ("Tám", E1, "0912 345", "0912345") if x in page]))
print("── AI 사용")
act(c1, "/vi/matches", ('name="grant"', 'value="1"')); s, b = cvup(c1, PDFCV); check("9 with consent the AI reads it", s == 200 and b["source"] == "AI", b)
log = json.load(open(os.path.join(WORK, "mock_log.json"))); sent = json.dumps(log[-4:], ensure_ascii=False); check("10 nothing personal reached the AI", not any(x in sent for x in ("tam.secret", "0912 345", "Bí Mật", "12/03/1998", "Nguyễn E Tám")))
r = q(f"select count(*)::int n from \"CandidateDocument\" where \"candidateId\"='{P1}' and kind='RESUME'"); d = q(f"select id,file,\"shareWithOrgs\" s from \"CandidateDocument\" where \"candidateId\"='{P1}'")[0]
check("11 one resume kept, private, old file removed", r[0]["n"] == 1 and d["s"] is False and len([f for f in os.listdir(DATA) if f.startswith(P1)]) == 1)
q(f"update \"CandidateProfile\" set \"highestEdu\"='BACHELOR',\"experienceMonths\"=6 where id='{P1}'"); q('delete from "RateLimit"'); act(c1, "/vi/profile", ('name="grant"', 'value="0"'))
s, b = cvup(c1, docx("Vận hành máy CNC, 3 năm kinh nghiệm tại nhà máy sản xuất linh kiện\nTốt nghiệp cao đẳng cơ khí và làm việc với AutoCAD hằng ngày trong xưởng"), "cv.docx")
p = q(f"select \"highestEdu\" e,\"experienceMonths\" x from \"CandidateProfile\" where id='{P1}'")[0]; check("12 docx works; existing values are kept and reported", s == 200 and p == {"e": "BACHELOR", "x": 6} and set(b["conflicts"]) >= {"highestEdu", "experienceMonths"}, (b, p))
q(f"update \"CandidateProfile\" set \"experienceMonths\"=36,\"highestEdu\"='COLLEGE' where id='{P1}'")
print("── 새 공고 → 구직자")
q('delete from "RateLimit"'); clone("e2e11new", "E2E11 Thợ CNC mới", "DRAFT"); q("update \"Organization\" set plan='PRO',\"planUntil\"=now()+interval '30 day' where id='%s'" % KRCO)
s, _, page = co.get("/vi/org/opportunities"); post_form(co, "/vi/org/opportunities", co.find_form(page, ('value="e2e11new"', 'value="OPEN"')))
check("13 publishing reaches the matching candidate", wait(lambda: n1(f"select count(*)::int n from \"Match\" where direction='TO_CANDIDATE' and \"candidateId\"='{P1}' and \"oppId\"='e2e11new'") == 1 and notif("MATCH_NEW", [U1]) == 1, 30))
q(f"update \"CandidateProfile\" set searchable=false where id='{P1}'"); q("delete from \"Match\" where direction='TO_ORG'"); refresh(c1); time.sleep(3)
check("14 opted-out candidates never reach companies", n1(f"select count(*)::int n from \"Match\" where direction='TO_ORG' and \"candidateId\"='{P1}'") == 0)
print("── 마감일")
F = ('name="closesAt"',); ed = "/vi/org/opportunities/e2e11job/edit"; s, _, page = co.get(ed)
base = {"title": "E2E11 Vận hành máy CNC", "category": "MANUFACTURING", "workCountry": "KR", "region": "Seoul", "visaTypes": "E-7-3", "minEdu": "", "minExperienceMonths": "24", "minTopik": "", "salaryMin": "2500000", "salaryMax": "", "currency": "KRW", "description": "Vận hành máy CNC trong nhà máy", "descLang": "vi", "headcount": "5"}
def save(**k): return post_form(co, ed, co.find_form(page, F), list({**base, **k}.items()))
_, _, p = save(closesAt="2020-01-01"); check("15 past deadline refused", VI["form"]["errors"]["deadline"] in alert(p), alert(p))
soon = (datetime.now(timezone.utc) + timedelta(hours=9, days=2)).strftime("%Y-%m-%d"); save(closesAt=soon)
r = q("select \"closesAt\"::text c,headcount h from \"JobPosting\" where id='e2e11job'")[0]; check("16 saved as the end of that Korean day", r["c"].startswith((datetime.strptime(soon, "%Y-%m-%d")).strftime("%Y-%m-%d") + " 14:59:59") and r["h"] == 5, r)
s, _, pg = anon.get("/ko/opportunities/jobs/e2e11job"); check("17 D-day and structured data", "D-" in text(pg) and "validThrough" in pg and '"totalJobOpenings":5' in pg)
s, _, pg = anon.get("/vi/opportunities?tab=jobs&sort=deadline"); check("18 closest deadline first", 0 < pg.find("e2e11job") < (pg.find(CNC_JOB) if CNC_JOB in pg else len(pg)))  # 마감 없는 글은 뒤쪽 쪽에 있을 수 있다
q(f"insert into \"Bookmark\" (id,\"userId\",\"oppType\",\"oppId\") values ('e2e11bm','{CAND_U}','JOB','e2e11job')" if "CAND_U" in globals() else f"insert into \"Bookmark\" (id,\"userId\",\"oppType\",\"oppId\") select 'e2e11bm',\"userId\",'JOB','e2e11job' from \"CandidateProfile\" where id='{P1}'")
q(f"delete from \"Application\" where \"candidateId\"='{P1}'"); jobs(); jobs(); check("19 saved posting: one reminder", notif("BOOKMARK_CLOSING", [U1]) == 1)
q(f"update \"JobPosting\" set \"closesAt\"={utc}-interval '1 minute' where id='e2e11job'")
check("20 hidden the moment it passes", notfound(anon.get("/vi/opportunities/jobs/e2e11job")[2]) and "e2e11job" not in anon.get("/sitemap.xml")[2])
s, r = jobs(); check("21 closed automatically, company told", r["closed"] == 1 and q("select status s from \"JobPosting\" where id='e2e11job'")[0]["s"] == "CLOSED" and notif("OPP_CLOSED") >= 1, r)
pg = co.get("/vi/org/opportunities")[2]; check("22 cannot reopen without a new date", VI["deadline"]["reopenHint"] in html.unescape(pg))
print("── 회원 관리·처리 기록")
MU = f"/vi/admin/users?q={E1}"
check("23 admins only", E1 in admin.get(MU)[2] and E1 not in co.get(MU)[2] and "CV_UPLOADED" not in co.get("/vi/admin/audit")[2] and "CV_UPLOADED" in admin.get("/vi/admin/audit?action=CV_")[2])
SF = ('name="note"', f'value="{U1}"'); f = admin.find_form(admin.get(MU)[2], SF); post_form(co, MU, f, [("note", "hack")]); check("24 others cannot suspend", q(f"select status s from \"User\" where id='{U1}'")[0]["s"] == "ACTIVE")
act(admin, MU, SF, [("note", "spam test")]); check("25 suspended and signed out", q(f"select status s from \"User\" where id='{U1}'")[0]["s"] == "SUSPENDED" and not can_login(E1, "First-pass1") and "spam test" in admin.get(f"/vi/admin/audit?user={U1}")[2])
act(admin, MU, ('value="USER"', f'value="{U1}"')); check("26 lifted", can_login(E1, "First-pass1"))
AID = q("select id from \"User\" where role='ADMIN'")[0]["id"]; post_form(admin, MU, f, [("id", AID), ("note", "self")]); check("27 an admin cannot be suspended", q(f"select status s from \"User\" where id='{AID}'")[0]["s"] == "ACTIVE")
print("── 이력서·CSV")
c1 = Client(); c1.login(E1, "First-pass1")
for l in ("ko", "vi", "en"): s, _, pg = c1.get(f"/{l}/cv"); check(f"28 resume in {l}", s == 200 and "Nguyễn E Tám" in pg and E1 in pg and "AutoCAD" in pg)
check("29 contact can be hidden", E1 not in text(c1.get("/vi/cv?contact=0")[2]))
A = q(f"select id,status from \"Application\" where \"orgId\"='{KRCO}' limit 1")[0]; CU = f"/vi/org/applications/{A['id']}/cv"; um = q(f"select u.email e from \"User\" u join \"CandidateProfile\" c on c.\"userId\"=u.id join \"Application\" a on a.\"candidateId\"=c.id where a.id='{A['id']}'")[0]["e"]
q(f"update \"Application\" set status='SUBMITTED' where id='{A['id']}'"); a_, b_ = co.get(CU)[2], raw_get(co, "/api/org/applicants?lang=vi")
q(f"update \"Application\" set status='INTERVIEW' where id='{A['id']}'"); c_ = co.get(CU)[2]; d_ = raw_get(co, "/api/org/applicants?lang=vi&stage=INTERVIEW")
q(f"update \"Application\" set status='{A['status']}' where id='{A['id']}'")
check("30 contact appears only from the interview stage", um not in a_ and um not in b_[2] and um in c_ and um in d_[2], (b_[0], d_[0]))
univ = Client(); univ.login("demo.university@example.com", PW); mine = {r["t"] for r in q(f"select title t from \"JobPosting\" where \"orgId\"='{KRCO}'")}; ucsv = raw_get(univ, "/api/org/applicants")
check("31 other organizations and candidates cannot open them", notfound(univ.get(CU)[2]) and raw_get(cand, "/api/org/applicants")[0] == 404 and raw_get(anon, "/api/org/applicants")[0] == 404 and ucsv[0] == 200 and not any(t in ucsv[2] for t in mine), ucsv[0])
check("32 CSV is Excel-ready and logged", b_[1].startswith("text/csv") and b_[2].startswith("\ufeff") and n1("select count(*)::int n from \"AuditLog\" where action='APPLICANTS_EXPORTED'") >= 2)
print("── 소식·홈")
q(f"insert into \"ExternalLead\" (id,source,\"externalId\",kind,title,\"orgName\",country,url,data,status,\"firstSeenAt\",\"lastSeenAt\") values ('e2e11n','FEED','e2e11n','NEWS','E2E11 소식 <b>x</b>','E2E11대','KR','https://example.com/n','{{\"summary\":\"요약\"}}','NEW',{utc},{utc})")
check("33 not public before approval", "E2E11 소식" not in anon.get("/vi/news")[2] + anon.get("/vi")[2])
act(admin, "/vi/admin/leads?kind=NEWS", ('value="e2e11n"',), [("action", "APPROVE")]); pg = anon.get("/vi/news")[2]
check("34 approved news on the news page and home", "E2E11 소식 &lt;b&gt;" in pg and 'href="https://example.com/n"' in pg and "E2E11 소식" in anon.get("/vi")[2] and "e2e11new" in anon.get("/vi")[2])
E8 = ('name="email"', 'name="password"'); act(c1, "/vi/account", E8, [("email", "x9@e2e8.test"), ("password", "First-pass1")]); act(c1, "/vi/account", (VI["emailChange"]["cancel"],)); check("35 email change cancelled cleanly", n1('select count(*)::int n from "EmailChange"') == 0 and 'name="email"' in c1.get("/vi/account")[2])
for l in ("ko", "vi", "en"):
    bad = [x for x in ("", "/news", "/opportunities") if anon.get(f"/{l}{x}")[0] != 200] + [x for x in ("/admin/users", "/admin/audit") if admin.get(f"/{l}{x}")[0] != 200] + [x for x in ("/matches", "/profile") if c1.get(f"/{l}{x}")[0] != 200]; check(f"36 pages render in {l}", not bad, bad)
q(f"update \"Organization\" set plan='{PLAN['plan']}',\"planUntil\"=" + ("null" if PLAN['u'] is None else f"'{PLAN['u']}'") + f" where id='{KRCO}'")
wipe(); summary()
