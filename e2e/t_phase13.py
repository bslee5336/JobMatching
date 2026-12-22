# Phase 13: 오픈 준비, 기관 소개·문의, 엑셀 일괄 등록, 방문 통계, 목록 쪽 나누기
from common import *

L, RC, IQ, IM, TR = VI["launch"], VI["recruit"], VI["inquiries"], VI["oppImport"], VI["traffic"]
reset(); q('delete from "DailyStat"'); q('delete from "Inquiry"'); q('delete from "SystemState"'); q("delete from \"Notification\" where kind in ('INQUIRY_NEW','WEEKLY_REPORT')")
q("delete from \"JobPosting\" where title like 'E2E13%'")
admin = Client(); admin.login(ADMIN_EMAIL, ADMIN_PW); AID = q(f"select id from \"User\" where email='{ADMIN_EMAIL}'")[0]["id"]
ko = Client(); ko.login("demo.company.kr@example.com", PW)
cand = Client(); cand.login("demo.candidate@example.com", PW)
for c in (admin, ko, cand):
    for ck in c.jar: ck.secure = False

print("── 오픈 준비")
LP = "/vi/admin/launch"
for name, c in (("anonymous", Client()), ("candidate", cand), ("organization", ko)):
    s, _, p = c.get(LP); check(f"1 {name} can't open the checklist", redirected(s, p) or notfound(p) or L["items"]["mail"]["title"] not in p)
_, _, p = admin.get(LP); check("2 every item listed, no secret shown", all(html.escape(x["title"], quote=False) in p for x in L["items"].values()) and "test-mock" not in p and "0000 TEST" not in p and os.environ["SESSION_SECRET"] not in p)
f = lambda what: ('name="what"', f'value="{what}"')
BODY = [json.load(open(f"{ROOT}/src/dictionaries/{l}.json"))["launch"]["testBody"] for l in ("ko", "vi", "en")]
tests = lambda t0, to="@": [m for m in mails_since(t0, to) if any(b in m for b in BODY)]  # 받는 사람의 언어로 나간다. 다른 알림 메일은 세지 않는다
t0 = int(time.time() * 1000) - 1000
_, _, p = act(admin, LP, f("mail")); check("3 test mail goes to me only", L["testOk"]["mail"] in p and wait(lambda: len(tests(t0, ADMIN_EMAIL)) == 1 == len(tests(t0))), (alert(p), tests(t0), len(mails_since(t0, "@"))))
_, _, p = act(admin, LP, f("ai")); check("4 AI check", L["testOk"]["ai"] in p, alert(p))
_, _, pg = admin.get(LP); form = admin.find_form(pg, f("mail")); t0 = int(time.time() * 1000)
post_form(cand, LP, form); time.sleep(1); got = tests(t0); check("5 a candidate can't send the test mail", got == [], got)
MF = ('value="legal"',); act(admin, LP, MF); done = lambda: (q("select value from \"SystemState\" where key='manual:legal'") or [{"value": {}}])[0]["value"].get("done")
check("6 manual item marked and logged", done() is True and n1("select count(*)::int n from \"AuditLog\" where action='LAUNCH_ITEM'") >= 1)
form = admin.find_form(admin.get(LP)[2], MF); post_form(ko, LP, form); check("7 only an admin can unmark", done() is True)
post_form(admin, LP, form); check("8 unmarked", done() is False)
s, _ = jobs(); check("9 scheduled run is recorded", s == 200 and n1("select count(*)::int n from \"SystemState\" where key='jobs'") == 1)

print("── 기관 소개와 문의")
for t, k in (("company", "COMPANY"), ("agency", "STUDY_AGENCY"), ("university", "UNIVERSITY")):
    s, _, p = Client().get(f"/vi/for/{t}"); check(f"10 landing {t}", s == 200 and html.escape(RC["pages"][k]["title"], quote=False) in p and f"/for/{t}" in p)
s, _, p = Client().get("/vi/for/other"); check("11 unknown type is 404", s == 404 or notfound(p))
IP, IF = "/vi/for/university", ('name="orgName"',)
good = [("orgName", "ĐH <b>Thử</b>"), ("name", "Trần A"), ("email", "Lien.He@univ.test"), ("phone", ""), ("message", "Cho hỏi về phí."), ("consent", "on")]
_, _, p = act(Client(), IP, IF, [x for x in good if x[0] != "consent"]); check("12 consent needed", RC["errors"]["consent"] in alert(p), alert(p))
_, _, p = act(Client(), IP, IF, [("email", "nope") if x[0] == "email" else x for x in good]); check("13 bad email refused", RC["errors"]["invalid"] in alert(p), alert(p))
act(Client(), IP, IF, good + [("website", "http://spam")]); check("14 bot field: nothing saved", n1('select count(*)::int n from "Inquiry"') == 0)
_, _, p = act(Client(), IP, IF, good); row = q('select * from "Inquiry"')
check("15 saved, admin told", RC["sent"] in p and len(row) == 1 and row[0]["orgType"] == "UNIVERSITY" and row[0]["email"] == "lien.he@univ.test" and notif("INQUIRY_NEW", [AID]) == 1, row)
for _ in range(6): _, _, p = act(Client(), IP, IF, good)
check("16 limited per address", RC["errors"]["rate"] in alert(p) and n1('select count(*)::int n from "Inquiry"') <= 5, alert(p))
q(f"delete from \"Inquiry\" where id<>'{row[0]['id']}'"); QP = "/vi/admin/inquiries"
s, _, p = ko.get(QP); check("17 organizations can't read inquiries", "lien.he@univ.test" not in p)
_, _, p = admin.get(QP); form = admin.find_form(p, (row[0]["id"],)); check("18 shown, markup escaped", "lien.he@univ.test" in p and "<b>Thử</b>" not in p)
post_form(cand, QP, form, [("status", "CLOSED"), ("note", "x")]); check("19 only an admin can change it", q('select status from "Inquiry"')[0]["status"] == "NEW")
post_form(admin, QP, form, [("status", "CONTACTED"), ("note", "đã gọi")]); r = q('select status,note from "Inquiry"')[0]; check("20 status and note kept", r == {"status": "CONTACTED", "note": "đã gọi"}, r)
q("update \"Inquiry\" set status='CLOSED', \"updatedAt\"=now()-interval '400 days'"); jobs(); check("21 closed inquiries are deleted after a year", n1('select count(*)::int n from "Inquiry"') == 0)

print("── 엑셀 일괄 등록")
AIDS = {v["exportedName"]: k for k, v in json.load(open(f"{ROOT}/.next/server/server-reference-manifest.json"))["node"].items()}
XP = "/vi/org/opportunities/import"
def upload(c, data, op="check", name="a.csv"):  # 브라우저가 보내는 서버 액션 호출과 같은 모양
    b = uuid.uuid4().hex; part = lambda n, v, fn="": f'--{b}\r\nContent-Disposition: form-data; name="{n}"{fn}\r\n\r\n'.encode() + v + b"\r\n"
    body = part("_1_op", op.encode()) + part("_1_file", data, f'; filename="{name}"\r\nContent-Type: application/octet-stream') + part("0", b'["$undefined","$K1"]') + f"--{b}--\r\n".encode()
    s, _, p = c._open(urllib.request.Request(BASE + XP, data=body, method="POST", headers={"Content-Type": f"multipart/form-data; boundary={b}", "Origin": BASE, "Next-Action": AIDS["importOpportunities"], "Accept": "text/x-component"}))
    for l in p.splitlines():
        m = re.match(r'^\w+:(\{"(?:rows|error|created|missing)".*\})$', l)
        if m: return json.loads(m.group(1))
    return {"status": s, "raw": p[:300]}
mine = lambda: n1("select count(*)::int n from \"JobPosting\" where title like 'E2E13%'")
s, ct, csvt = raw_get(ko, "/api/org/import-template?lang=vi"); s2, _, _ = raw_get(cand, "/api/org/import-template?lang=vi")
check("22 template for my organization type only", s == 200 and "csv" in ct and VI["orgOpp"]["fields"]["salaryMin"] in csvt and s2 == 404)
head = csvt.lstrip("\ufeff").splitlines()[0]
r = upload(ko, csvt.encode()); check("23 the template itself passes the check", r.get("rows") and not r["rows"][0].get("error"), r)
H13 = "title,category,workCountry,region,visaTypes,salaryMin,currency,description,descLang,closesAt\n"
line = lambda t, visa="E-7-4", end="2099-01-31": f'{t},MANUFACTURING,KR,Seoul,{visa},2500000,KRW,"Mô tả, công việc chi tiết",vi,{end}\n'
bad = H13 + line("E2E13 a") + line("E2E13 b", "E-9") + line("E2E13 c", end="2020-01-01")
r = upload(ko, bad.encode(), "save"); er = {x["line"]: x.get("error") for x in r.get("rows", [])}
check("24 one bad row: nothing saved, each reason given", er == {2: None, 3: "forbiddenVisa", 4: "deadline"} or er == {2: "$undefined", 3: "forbiddenVisa", 4: "deadline"}, r); check("25 really nothing", mine() == 0)
ok = H13 + "".join(line(f"E2E13 {i}") for i in range(3))
upload(ko, ok.encode()); check("26 checking doesn't save", mine() == 0)
r = upload(cand, ok.encode(), "save"); check("27 a candidate can't import", r.get("error") == "forbidden" and mine() == 0, r)
r = upload(ko, ok.encode(), "save"); st = q("select distinct status,\"orgId\" from \"JobPosting\" where title like 'E2E13%'"); check("28 saved as drafts of my organization", r.get("created") == 3 and mine() == 3 and st == [{"status": "DRAFT", "orgId": KRCO}], (r, st))
esc = lambda x: html.escape(x, quote=False)
def xlsx(rows):
    cell = lambda i, j, v: f'<c r="{chr(65 + j)}{i + 1}" t="inlineStr"><is><t>{esc(v)}</t></is></c>'
    z = io.BytesIO(); f = zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED); f.writestr("[Content_Types].xml", "<Types/>")
    f.writestr("xl/worksheets/sheet1.xml", "<worksheet><sheetData>" + "".join(f'<row r="{i + 1}">' + "".join(cell(i, j, v) for j, v in enumerate(r)) + "</row>" for i, r in enumerate(rows)) + "</sheetData></worksheet>"); f.close(); return z.getvalue()
r = upload(ko, xlsx([H13.strip().split(","), ["E2E13 xl & co", "MANUFACTURING", "KR", "Seoul", "E-7-4", "2500000", "KRW", "Mô tả công việc", "vi", "72686"]]), "save", "a.xlsx")
d = q("select \"closesAt\" from \"JobPosting\" where title='E2E13 xl & co'"); check("29 xlsx with an Excel date", r.get("created") == 1 and d and d[0]["closesAt"].startswith("2099-01-01"), (r, d))
X30 = [upload(ko, b"\x00\x01\x02binary-file"), upload(ko, H13.encode()), upload(ko, (H13 + line("E2E13 z") * 101).encode()), upload(ko, b"title,category\nx,y\n")]; check("30 unreadable, empty, too long, missing column", [x.get("error") for x in X30] == ["file", "empty", "tooMany", "columns"] and "description" in X30[3]["missing"], X30)
bomb = io.BytesIO(); zf = zipfile.ZipFile(bomb, "w", zipfile.ZIP_DEFLATED); zf.writestr("xl/worksheets/sheet1.xml", b"0" * 60_000_000); zf.close()
t = time.time(); r = upload(ko, bomb.getvalue(), "check", "b.xlsx"); check("31 a file that unpacks to 60 MB is refused", r.get("error") == "file" and time.time() - t < 15, r)

print("── 한꺼번에 게시")
was = q(f"select plan,\"planUntil\"::text u from \"Organization\" where id='{KRCO}'")[0]; opened = [r["id"] for r in q(f"select id from \"JobPosting\" where \"orgId\"='{KRCO}' and status='OPEN'")]
q(f"update \"Organization\" set plan='FREE' where id='{KRCO}'"); q(f"update \"JobPosting\" set status='CLOSED' where \"orgId\"='{KRCO}' and status='OPEN' and id<>'{CNC_JOB}'")
OP = "/vi/org/opportunities"; PB = (IM["publishAll"].split("{n}")[0],)
_, _, p = act(ko, OP, PB); st = {r["status"]: int(r["n"]) for r in q("select status,count(*)::int n from \"JobPosting\" where title like 'E2E13%' group by 1")}
check("32 publishes up to the plan limit, the rest stay drafts", sum(st.values()) == 4 and st.get("OPEN", 0) + st.get("REVIEW", 0) >= 1 and st.get("OPEN", 0) <= 1 and st.get("DRAFT", 0) >= 2, st)

print("── 방문 통계")
UA = {"Content-Type": "application/json"}
def hit(body, c=None, origin=BASE):
    h = {**UA, "Origin": origin}
    if c: h["Cookie"] = "; ".join(f"{k.name}={k.value}" for k in c.jar)
    try: return urllib.request.urlopen(urllib.request.Request(BASE + "/api/hit", data=json.dumps(body).encode(), method="POST", headers=h), timeout=20).status
    except urllib.error.HTTPError as e: return e.code
stat = lambda k: (q(f"select coalesce(sum(n),0)::int n from \"DailyStat\" where key='{k}'"))[0]["n"]
J = f"/vi/opportunities/jobs/{CNC_JOB}"
hit({"p": "/vi", "first": True, "r": "https://www.facebook.com/x?secret=1", "u": ""}); hit({"p": J, "first": False}); hit({"p": J, "first": False}, cand)
check("33 visits, source and views counted", (stat("visit"), stat("src:facebook"), stat("view:home"), stat(f"view:JOB:{CNC_JOB}")) == (1, 1, 1, 2), q('select * from "DailyStat"'))
hit({"p": J, "first": True}, ko); hit({"p": J}, admin); check("34 the organization and admins are not counted", stat(f"view:JOB:{CNC_JOB}") == 2 and stat("visit") == 1)
hit({"p": "/vi/opportunities/jobs/cmzzzzzzzzzzzzzzzzzzzzzzz"}); hit({"p": "/vi/reset/abcdefghijk"}); check("35 unknown postings and private pages leave no row", n1("select count(*)::int n from \"DailyStat\" where key like '%zzz%' or key like '%reset%'") == 0)
check("36 other sites can't add visits", hit({"p": "/vi", "first": True}, origin="https://evil.test") == 403 and stat("visit") == 1)
q('delete from "RateLimit"')
for i in range(75): hit({"p": "/vi", "first": True, "u": f"camp{i}"})
check("37 number of source names is capped", n1("select count(*)::int n from \"DailyStat\" where key like 'src:%'") <= 61 and stat("visit") == 76, stat("visit"))
cols = [r["column_name"] for r in q("select column_name from information_schema.columns where table_name='DailyStat'")]; check("38 only day, key and total are stored", sorted(cols) == ["day", "key", "n"], cols)
_, _, p = ko.get(OP); check("39 organization sees views", TR["views"] in p and re.search(TR["views"] + r"\s*(?:<!-- -->)?\s*<strong[^>]*>2<", p) is not None)
_, _, p = admin.get("/vi/admin/stats?p=7"); check("40 report shown", TR["funnel"]["cvs"] in p and "Facebook" in p)
s, ct, body = raw_get(admin, "/api/admin/stats?days=7"); s2, _, _ = raw_get(ko, "/api/admin/stats?days=7"); check("41 CSV for admins only, no names", s == 200 and "csv" in ct and "facebook,1" in body and "@" not in body and s2 == 404)

print("── 목록 쪽 나누기")
q("insert into \"JobPosting\" (id,\"orgId\",\"workCountry\",title,category,\"visaTypes\",\"salaryMin\",currency,region,description,\"descLang\",status,\"closesAt\",\"createdAt\",\"updatedAt\") select 'e2e13page'||lpad(i::text,6,'0'), '" + KRCO + "','VN','E2E13 trang '||i,'IT','{}',100,'USD','Hanoi','mô tả','vi','OPEN', now()+(100-i)*interval '1 day'+interval '40 days', now()-interval '400 days'-i*interval '1 day', now() from generate_series(1,70) i")
ids = lambda url: re.findall(r"/opportunities/jobs/(e2e13page\d+)", Client().get(url)[2]); B = "/vi/opportunities?q=E2E13+trang"
got = [list(dict.fromkeys(ids(f"{B}&page={i}"))) for i in (1, 2, 3)]; check("42 every posting can be reached", [len(x) for x in got] == [30, 30, 10] and len(set(sum(got, []))) == 70, [len(x) for x in got])
check("43 deadline order covers all of them", ids(f"{B}&sort=deadline")[0] == "e2e13page000070"); check("44 out-of-range page is fine", set(ids(f"{B}&page=999")) == set(got[2]) and len(ids(f"{B}&page=abc")) > 0)
q("delete from \"JobPosting\" where title like 'E2E13%'")

# 다음 테스트가 쓰는 기관을 원래대로
q(f"update \"Organization\" set plan='{was['plan']}', \"planUntil\"={repr(was['u']) if was['u'] else 'null'} where id='{KRCO}'")
for i in opened: q(f"update \"JobPosting\" set status='OPEN' where id='{i}'")
reset(); summary()
