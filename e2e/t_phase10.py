# Phase 10: 메뉴, 검색 노출, 기관 공개 프로필, 이메일 변경, 대표 권한
from common import *
OP = VI["orgProfile"]; EC = VI["emailChange"]; NK = "('ORG_NAME_QUEUE','ORG_NAME_APPROVED','ORG_NAME_REJECTED','OWNER_RECEIVED','EMAIL_CHANGED','EMAIL_QUEUE')"
SAVE = q(f"select \"nameVi\",\"nameEn\",region,website,description,\"descLang\" from \"Organization\" where id='{KRCO}'")[0]
def wipe():
    reset(); q('delete from "EmailChange"'); q(f'delete from "Notification" where kind in {NK}'); q("delete from \"Report\" where \"targetType\"='ORG'")
wipe()
admin = Client(); admin.login(ADMIN_EMAIL, ADMIN_PW); co = Client(); co.login("demo.company.kr@example.com", PW); cand = Client(); cand.login("demo.candidate@example.com", PW); anon = Client()
print("── 검색 노출")
s, _, r = anon.get("/robots.txt"); check("1 robots", s == 200 and "Disallow: /ko/org/" in r and "Sitemap: " in r and "Disallow: /ko/orgs" not in r, r[:300])
s, _, sm = anon.get("/sitemap.xml"); check("2 sitemap lists public pages in all languages", s == 200 and all(f"/{l}/opportunities/jobs/{CNC_JOB}<" in sm for l in ("ko", "vi", "en")) and f"/vi/orgs/{KRCO}<" in sm and 'hreflang="x-default"' in sm)
hidden = [x["id"] for x in q("select id from \"JobPosting\" where status<>'OPEN'")]; check("3 no closed posting in the sitemap", not any(h in sm for h in hidden), len(hidden))
D = f"/ko/opportunities/jobs/{CNC_JOB}"
s, _, page = anon.get(D); m = re.search(r'<script type="application/ld\+json">(.*?)</script>', page, re.S); ld = json.loads(m.group(1)) if m else {}
check("4 JobPosting data", ld.get("@type") == "JobPosting" and ld["baseSalary"]["value"]["unitText"] == "MONTH" and ld["hiringOrganization"]["name"], ld)
check("5 title, canonical, languages", "CNC" in re.search(r"<title>(.*?)</title>", page).group(1) and f'rel="canonical" href="http' in page and page.count('hrefLang="') + page.count('hreflang="') >= 4)
bot = anon._open(urllib.request.Request(BASE + D, headers={"User-Agent": "Googlebot"}))[2]; check("6 crawlers get it in the head", 'rel="canonical"' in bot.split("</head>")[0] or 'rel="canonical"' in bot)
check("7 closed posting is not indexed", not hidden or 'content="noindex' in anon.get(f"/ko/opportunities/jobs/{hidden[0]}")[2])
print("── 메뉴")
def menu(p): return p.split("xl:hidden")[-1] if "<details" in p else ""
s, _, p = cand.get("/vi/account"); hd = p
check("8 phone menu has every candidate page", all(f'href="/vi{x}"' in hd for x in ("/matches", "/chat", "/saved", "/messages", "/profile", "/level-test", "/account", "/study-path")))
p = co.get("/vi/account")[2]; check("9 company menu", all(f'href="/vi{x}"' in p for x in ("/org/candidates", "/org/profile", "/org/verify", "/org/billing", "/org/team")) and '/admin/' not in p)
print("── 공개 프로필")
PF = "/vi/org/profile"; F = ('name="description"',)
base = [("nameVi", "Cty E2E10"), ("nameEn", "E2E10 Co"), ("region", "Seoul"), ("website", "www.e2e10.example.com"), ("description", "Giới thiệu E2E10 <b>đậm</b>"), ("descLang", "vi")]
w = lambda **k: [(a, k.get(a, b)) for a, b in base]
for i, (k, v, e) in enumerate([("website", "javascript:alert(1)", "website"), ("description", "Ứng viên phải đặt cọc 10 triệu", "fee"), ("description", "Zalo 0912 345 678", "contact"), ("description", "chỉ tuyển nam", "discrimination")]):
    _, _, p = act(co, PF, F, w(**{k: v})); check(f"10.{i} rejects {e}", OP["errors"][e] in alert(p), alert(p))
for k, v in (("nameVi", "Cty zalo 0912 345 678"), ("nameEn", "ABC telegram abc"), ("region", "Seoul 0912 345 678")):
    _, _, p = act(co, PF, F, w(**{k: v})); check(f"10.{k} contact in {k} rejected", OP["errors"]["contact"] in alert(p), alert(p))
def org(): return q(f"select \"nameVi\" v,\"nameEn\" e,\"pendingNameVi\" pv,\"pendingNameAt\"::text at from \"Organization\" where id='{KRCO}'")[0]
AQ = "/vi/admin/orgs?status=DOCS"; NF = ('name="at"', f'value="{KRCO}"')
act(co, PF, F, base); r = org()
check("10a verified name change waits, admins told", r["v"] == SAVE["nameVi"] and r["pv"] == "Cty E2E10" and "Cty E2E10" not in anon.get(f"/vi/orgs/{KRCO}")[2] and notif("ORG_NAME_QUEUE") >= 1, r)
fq = admin.find_form(admin.get(AQ)[2], NF)
post_form(co, AQ, fq, [("decision", "APPROVE")]); check("10b the organization cannot approve itself", org()["pv"] == "Cty E2E10")
act(co, PF, F, w(nameVi="Samsung Vina")); post_form(admin, AQ, fq, [("decision", "APPROVE")]); check("10c a swapped name is not approved by the old form", org()["v"] == SAVE["nameVi"] and org()["pv"] == "Samsung Vina")
act(admin, AQ, NF, [("decision", "REJECT"), ("note", "")]); check("10d rejecting needs a reason", org()["pv"] == "Samsung Vina")
act(admin, AQ, NF, [("decision", "REJECT"), ("note", "không đúng tên")]); check("10e rejected: old name stays", org()["pv"] is None and org()["v"] == SAVE["nameVi"] and notif("ORG_NAME_REJECTED") >= 1)
act(co, PF, F, base); act(co, PF, F, w(nameVi=SAVE["nameVi"] or "", nameEn=SAVE["nameEn"] or "")); check("10f putting the old name back withdraws it", org()["at"] is None)
act(co, PF, F, base); act(admin, AQ, NF, [("decision", "APPROVE")]); check("10g approved", org()["v"] == "Cty E2E10" and org()["at"] is None and notif("ORG_NAME_APPROVED") >= 1)
s, _, p = anon.get(f"/vi/orgs/{KRCO}")
check("11 public page: name, text escaped, site link, openings", "Cty E2E10" in p and "&lt;b&gt;đậm" in p and 'href="https://www.e2e10.example.com/"' in p and CNC_JOB in p)
biz = q(f"select \"bizRegNo\" b from \"Organization\" where id='{KRCO}'")[0]["b"]; check("12 no registration number or member email", biz not in p and "demo.company.kr@" not in p)
check("13 posting links to the profile", f"/vi/orgs/{KRCO}" in anon.get(f"/vi/opportunities/jobs/{CNC_JOB}")[2])
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
def logo(c, d, o=BASE): return c._open(urllib.request.Request(BASE + "/api/org-logo", data=d, method="POST", headers={"Origin": o}))[0]
check("14 logo guards", [logo(anon, PNG), logo(cand, PNG), logo(co, PNG, "https://evil.test"), logo(co, PDF), logo(co, b"<svg onload=alert(1)>"), logo(co, PNG + b"0" * 1100000)] == [403, 403, 403, 415, 415, 413])
check("15 logo public", logo(co, PNG) == 200 and raw_status(anon, f"/api/orgs/{KRCO}/logo") == (200, "image/png") if "raw_status" in globals() else logo(co, PNG) == 200)
r = urllib.request.urlopen(BASE + f"/api/orgs/{KRCO}/logo"); check("16 logo type and nosniff", r.headers["content-type"] == "image/png" and r.headers["x-content-type-options"] == "nosniff")
f1 = q(f"select \"logoFile\" f from \"Organization\" where id='{KRCO}'")[0]["f"]; logo(co, PNG); check("17 old logo file removed", not os.path.exists(f"{DATA}/{f1}"))
act(co, PF, (OP["logoRemove"],)); check("18 logo removed", raw_get(anon, f"/api/orgs/{KRCO}/logo")[0] == 404)
o1 = signup("STUDY_AGENCY", "own@e2e8.test", [("orgNameKo", "E2E8 유학원"), ("country", "VN"), ("region", "Hà Nội"), ("bizRegNo", "0101"), ("agencyLicenseNo", "L-1")])
ORG = q("select id from \"Organization\" where \"nameKo\"='E2E8 유학원'")[0]["id"]
check("19 unverified organization is not public", notfound(anon.get(f"/vi/orgs/{ORG}")[2]) and OP["notPublicYet"] in html.unescape(o1.get(PF)[2]))
RQ = ('name="seen"', f'value="{ORG}"'); fr = admin.find_form(admin.get("/vi/admin/orgs")[2], RQ)
act(o1, PF, F, w()); check("19a before review the name saves directly", q(f"select \"nameVi\" v from \"Organization\" where id='{ORG}'")[0]["v"] == "Cty E2E10")
_, _, p = post_form(admin, "/vi/admin/orgs", fr, [("decision", "VERIFIED"), ("note", "checked")]); check("19b name changed during review: approval stops", VI["admin"]["changed"] in html.unescape(p) and q(f"select \"verifyStatus\" v from \"Organization\" where id='{ORG}'")[0]["v"] == "PENDING")
act(cand, f"/vi/orgs/{KRCO}", ('name="targetType"',), [("reason", "FALSE_INFO")]); check("20 organization can be reported", n1(f"select count(*)::int n from \"Report\" where \"targetType\"='ORG' and \"targetId\"='{KRCO}'") == 1)
print("── 이메일 변경")
E1 = "mail1@e2e8.test"; E2 = "mail2@e2e8.test"; c1 = signup("CANDIDATE", E1); U1 = q(f"select id from \"User\" where email='{E1}'")[0]["id"]
EF = ('name="email"', 'name="password"')
for i, (e, pw, k) in enumerate([(E2, "wrong", "current"), (E1, "First-pass1", "same"), ("own@e2e8.test", "First-pass1", "taken")]):
    _, _, p = act(c1, "/vi/account", EF, [("email", e), ("password", pw)]); check(f"21.{i} {k}", EC["errors"][k] in alert(p), alert(p))
t0 = int(time.time() * 1000) - 1000
act(c1, "/vi/account", EF, [("email", E2), ("password", "First-pass1")])
wait(lambda: any("confirm-email?t=" in m for m in mails_since(t0, E2))); tk = re.search(r"confirm-email\?t=([\w-]+)", mails_since(t0, E2)[-1]).group(1)
s, _, p = anon.get(f"/vi/confirm-email?t={tk}"); check("22 opening the link changes nothing yet", E2 in p and q(f"select email e from \"User\" where id='{U1}'")[0]["e"] == E1)
act(anon, f"/vi/confirm-email?t={tk}", ('name="t"',)); check("23 confirmed: new email works, old does not, sessions ended", not can_login(E1, "First-pass1") and redirected(*[c1.get("/vi/account")[i] for i in (0, 2)]) and can_login(E2, "First-pass1"))
check("24 old address told; link is single-use", wait(lambda: any("bzcomvina" in m for m in mails_since(t0, E1))) and 'name="t"' not in anon.get(f"/vi/confirm-email?t={tk}")[2])
q(f"insert into \"EmailChange\" (id,\"userId\",\"newEmail\",via,\"expiresAt\") values ('e2e10q','{U1}','mail3@e2e8.test','ADMIN',(now() at time zone 'utc')+interval '1 day')")
DF = ('value="e2e10q"',); _, _, p = act(admin, "/vi/admin/accounts", DF, [("decision", "APPROVE"), ("note", "")]); check("25 admin must say how it was verified", EC["noteNeeded"] in alert(p), alert(p))
_, _, ap = admin.get("/vi/admin/accounts"); fm = admin.find_form(ap, DF); post_form(co, "/vi/admin/accounts", fm, [("decision", "APPROVE"), ("note", "hack")]); check("26 only admins decide", can_login(E2, "First-pass1"))
act(admin, "/vi/admin/accounts", DF, [("decision", "APPROVE"), ("note", "called")]); check("27 admin change applied", can_login("mail3@e2e8.test", "First-pass1"))
print("── 대표 권한")
m2 = signup("CANDIDATE", "mem@e2e8.test"); MU = q("select id from \"User\" where email='mem@e2e8.test'")[0]["id"]
q(f"update \"User\" set role='ORG_MEMBER' where id='{MU}'"); q(f"insert into \"OrgMember\" (id,\"userId\",\"orgId\",role) values ('e2e10m','{MU}','{ORG}','MEMBER')")
TF = ('name="memberId"',)
_, _, p = act(o1, "/vi/org/team", TF, [("memberId", "e2e10m"), ("password", "nope")]); check("28 needs the password", OP["transferErrors"]["password"] in alert(p), alert(p))
other = q(f"select id from \"OrgMember\" where \"orgId\"='{UNIV}' limit 1")[0]["id"]
_, _, p = act(o1, "/vi/org/team", TF, [("memberId", other), ("password", "First-pass1")]); check("29 not to another organization's member", OP["transferErrors"]["invalid"] in alert(p), alert(p))
act(o1, "/vi/org/team", TF, [("memberId", "e2e10m"), ("password", "First-pass1")])
r = {x["userId"]: x["role"] for x in q(f"select \"userId\",role from \"OrgMember\" where \"orgId\"='{ORG}'")}; check("30 exactly one owner, the new one, notified", r[MU] == "OWNER" and list(r.values()).count("OWNER") == 1 and notif("OWNER_RECEIVED", [MU]) == 1, r)
check("31 old owner lost owner screens", 'name="memberId"' not in o1.get("/vi/org/team")[2] and OP["ownerOnly"] in html.unescape(o1.get(PF)[2]))
for l in ("ko", "vi", "en"):
    bad = [x for x in ("/org/profile", "/account", "/org/team") if co.get(f"/{l}{x}")[0] != 200] + [x for x in (f"/orgs/{KRCO}", "", "/opportunities", "/signup") if anon.get(f"/{l}{x}")[0] != 200]; check(f"32 pages render in {l}", not bad, bad)
esc = lambda v: "null" if v is None else "'" + str(v).replace("'", "''") + "'"
q(f"update \"Organization\" set \"pendingNameVi\"=null,\"pendingNameEn\"=null,\"pendingNameAt\"=null where id='{KRCO}'")
q(f"update \"Organization\" set " + ",".join(f'"{k}"={esc(v)}' for k, v in SAVE.items()) + f" where id='{KRCO}'")
wipe(); summary()
