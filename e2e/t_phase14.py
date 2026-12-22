# Phase 14: 의견 보내기, 역할별 사용 설명서
from common import *

FB = VI["feedback"]
reset(); q('delete from "Feedback"'); q("delete from \"Notification\" where kind in ('FEEDBACK_NEW','FEEDBACK_REPLY')")
admin = Client(); admin.login(ADMIN_EMAIL, ADMIN_PW); AID = q(f"select id from \"User\" where email='{ADMIN_EMAIL}'")[0]["id"]
E1 = "fb@e2e8.test"; c1 = signup("CANDIDATE", E1); U1 = q(f"select id from \"User\" where email='{E1}'")[0]["id"]
univ = Client(); univ.login("demo.university@example.com", PW)
FP, FF, AP = "/vi/feedback", ('name="kind"',), "/vi/admin/feedback"
rows = lambda: q('select * from "Feedback" order by "createdAt"')

print("── 의견 보내기")
_, _, p = c1.get(FP + "?from=" + urllib.parse.quote("/vi/reset?t=SECRETTOKEN")); check("1 secrets in the address are dropped", 'value="/vi/reset"' in p and 'name="email"' not in p.split("</form>")[-2])
_, _, p = act(c1, FP, FF, [("kind", "HARD"), ("message", "ab")]); check("2 too short", FB["errors"]["invalid"] in alert(p) and rows() == [], alert(p))
_, _, p = act(c1, FP + "?from=/vi/matches", FF, [("kind", "HARD"), ("message", "Nút <b>khó</b> thấy")]); r = rows()
check("3 saved with role and page, admin told", FB["sent"] in p and len(r) == 1 and (r[0]["userId"], r[0]["role"], r[0]["path"], r[0]["kind"]) == (U1, "CANDIDATE", "/vi/matches", "HARD") and notif("FEEDBACK_NEW", [AID]) == 1, r)
act(c1, FP, FF, [("kind", "BUG"), ("message", "đường dẫn lạ"), ("from", "/vi/reset?t=SECRETTOKEN")]); act(c1, FP, FF, [("kind", "BUG"), ("message", "đường dẫn lạ"), ("from", "https://evil.test/x")])
check("4 server drops secrets and outside addresses", [x["path"] for x in rows()[1:]] == ["/vi/reset", None], [x["path"] for x in rows()])
act(univ, FP, FF, [("kind", "IDEA"), ("message", "Cần thêm bộ lọc")]); check("5 organization type kept", rows()[-1]["role"] == "UNIVERSITY")
act(Client(), FP, FF, [("kind", "BUG"), ("message", "Không đăng ký được"), ("email", "Guest@x.test")]); g = rows()[-1]; check("6 guests can send, with an email", (g["userId"], g["role"], g["email"]) == (None, "GUEST", "guest@x.test"), g)
n = len(rows()); act(Client(), FP, FF, [("kind", "BUG"), ("message", "spam spam"), ("website", "x")]); check("7 bot field ignored", len(rows()) == n)
for _ in range(6): _, _, p = act(Client(), FP, FF, [("kind", "BUG"), ("message", "nhiều lần")])
check("8 guests are limited", FB["errors"]["rate"] in alert(p) and len(rows()) <= n + 5, alert(p))

print("── 운영자 처리")
for name, c in (("guest", Client()), ("candidate", c1), ("organization", univ)):
    s, _, p = c.get(AP); check(f"9 {name} can't read the list", "guest@x.test" not in p and "Cần thêm bộ lọc" not in p)
F1 = r[0]["id"]; _, _, p = admin.get(AP); form = admin.find_form(p, (F1,)); gform = admin.find_form(p, (g["id"],))
check("10 listed, markup escaped, guests have no reply box", "guest@x.test" in p and "<b>khó</b>" not in p and 'name="reply"' in form and 'name="reply"' not in gform)
post_form(univ, AP, form, [("status", "DONE"), ("reply", "hack")]); check("11 only an admin can answer", rows()[0]["status"] == "NEW" and rows()[0]["reply"] is None)
post_form(admin, AP, form, [("status", "DONE"), ("reply", "Đã sửa, cảm ơn bạn")]); check("12 answered once, sender told", rows()[0]["status"] == "DONE" and notif("FEEDBACK_REPLY", [U1]) == 1)
post_form(admin, AP, form, [("status", "DOING"), ("reply", "Đã sửa, cảm ơn bạn")]); check("13 same reply does not notify again", notif("FEEDBACK_REPLY", [U1]) == 1)
_, _, p = c1.get(FP); check("14 sender sees the reply, others don't", "Đã sửa, cảm ơn bạn" in p and "Cần thêm bộ lọc" not in p and "Đã sửa, cảm ơn bạn" not in univ.get(FP)[2])
s, _, body = raw_get(c1, "/api/account/export"); check("15 in my data download", s == 200 and "khó" in body, (s, body[:200]))
q(f"update \"Feedback\" set status='DONE', \"updatedAt\"=now()-interval '400 days' where id='{g['id']}'"); jobs(); check("16 handled feedback is deleted after a year", all(x["id"] != g["id"] for x in rows()) and any(x["id"] == F1 for x in rows()))
act(c1, "/vi/account", ('name="confirm"', 'name="lang"'), [("password", "First-pass1"), ("confirm", "on")]); check("17 leaving deletes my feedback", all(x["userId"] != U1 for x in rows()) and len(rows()) > 0)

print("── 사용 설명서")
bad = [f"{l}/{w}" for l in ("ko", "vi", "en") for w in ("candidate", "company", "agency", "university", "labor") if Client().get(f"/{l}/guide/{w}")[0] != 200]; check("18 every guide opens", bad == [], bad)
s, _, p = Client().get("/vi/guide/admin"); check("19 unknown guide is 404", s == 404 or notfound(p))
labor = Client(); labor.login("demo.labor@example.com", PW)
who = {"university": (univ, "demo"), "labor": (labor, "demo")}
for w, (c, _) in who.items(): check(f"20 menu points {w} to its own guide", f"/vi/guide/{w}" in c.get("/vi/dashboard")[2])
# 설명서의 '화면 열기'가 실제로 열리는지, 그 역할로 로그인해 확인한다
def links(w): return sorted(set(re.findall(r'href="(/vi/(?!guide|feedback|for/|terms|privacy|login|signup|news)[^"?#]+)"', Client().get(f"/vi/guide/{w}")[2].split("<ol")[1].split("</ol>")[0])))
acc = {"candidate": "demo.candidate@example.com", "company": "demo.company.kr@example.com", "agency": "demo.agency@example.com", "university": "demo.university@example.com", "labor": "demo.labor@example.com"}
for w, e in acc.items():
    c = Client(); c.login(e, PW)
    for ck in c.jar: ck.secure = False
    res = {u: c.get(u) for u in links(w)}; bad = [u for u, (s, _, p) in res.items() if s != 200 or redirected(s, p) or notfound(p) or VI["orgOpp"]["unsupported"] in re.sub(r"<script.*?</script>", "", p, flags=re.S)]; check(f"21 links in the {w} guide open for that role", res and not bad, bad)
q('delete from "Feedback"'); reset(); summary()
