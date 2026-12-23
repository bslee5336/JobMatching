# Phase 9 점검: 검수 → 공개 → 등록 요청 → 가입 연결, 권한
from common import *
def clean():
    q("delete from \"ExternalLead\" where \"externalId\" like 'e2e9%'")
reset(); clean()
def lead(i, title, biz="9998887776"):
    q(f"insert into \"ExternalLead\" (id,source,\"externalId\",kind,title,\"orgName\",country,region,\"bizRegNo\",url,data,status,\"firstSeenAt\",\"lastSeenAt\") values ('e2e9{i}','WORK24','e2e9{i}','JOB','{title}','E2E8 외부회사','KR','서울','{biz}','https://example.com/j{i}','{{}}','NEW',(now() at time zone 'utc'),(now() at time zone 'utc'))")
lead("a", "E2E9 베트남어 통역"); lead("b", "E2E9 E-9 생산직")
admin = Client(); admin.login(ADMIN_EMAIL, ADMIN_PW); co = Client(); co.login("demo.company.kr@example.com", PW); anon = Client()
P = "/vi/admin/leads"
check("1 admin only", "e2e9a" not in co.get(P)[2] and "e2e9a" not in anon.get(P)[2] and "e2e9a" in admin.get(P)[2])
check("2 not public before review", "E2E9" not in anon.get("/vi/opportunities?tab=jobs")[2])
page = admin.get(P)[2]
fa = admin.find_form(page, ('value="e2e9a"',)); fb = admin.find_form(page, ('value="e2e9b"',))
post_form(admin, P, fb, [("action", "APPROVE")]); check("3 E-9 cannot be published", q("select status s from \"ExternalLead\" where id='e2e9b'")[0]["s"] == "NEW")
post_form(co, P, fa, [("action", "APPROVE")]); check("4 a company cannot approve", q("select status s from \"ExternalLead\" where id='e2e9a'")[0]["s"] == "NEW")
s, _, p = post_form(admin, P, fa, [("action", "INVITE")]); m = re.search(r"(http://localhost:3001)?/(?:vi|ko)/signup\?lead=([\w-]+)", html.unescape(p))
check("5 invite link has the site address", bool(m and m.group(1)), p[:200])
post_form(admin, P, admin.find_form(admin.get(P + "?status=INVITED")[2], ('value="e2e9a"',)), [("action", "APPROVE")])
s, _, page = anon.get("/vi/opportunities?tab=jobs"); check("6 approved job is public with original link", "E2E9 베트남어 통역" in page and "https://example.com/ja" in page and "E2E9 E-9" not in page)
SU = f"/vi/signup?lead={m.group(2)}"; s, _, page = anon.get(SU); check("7 signup is prefilled", 'value="E2E8 외부회사"' in page and 'value="9998887776"' in page)
n = Client(); f = n.find_form(page, ('name="lead"',))
time.sleep(3.1); s, loc, p = post_form(n, SU, f, [("role", "COMPANY"), ("name", "E Chín"), ("email", "ext@e2e8.test"), ("password", "First-pass1"), ("orgNameKo", "E2E8 외부회사"), ("country", "KR"), ("region", "서울"), ("bizRegNo", "9998887776"), ("consentPrivacy", "on"), ("consentCrossBorder", "on")])
o = q("select o.id,o.\"verifyStatus\" v from \"Organization\" o where \"nameKo\"='E2E8 외부회사'")
check("8 joined org is linked but still reviewed", s == 303 and o and o[0]["v"] == "PENDING" and q("select \"orgId\" o,\"inviteTokenHash\" h from \"ExternalLead\" where id='e2e9a'")[0] == {"o": o[0]["id"], "h": None}, (s, alert(p)))
check("9 link is single-use", 'name="lead"' not in anon.get(SU)[2])
clean(); reset(); summary()
