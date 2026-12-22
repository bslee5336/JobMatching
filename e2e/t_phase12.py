# Phase 12: 2단계 로그인, 스캔 이력서, 메시지 첨부, 첫 이용 안내
from common import *
import hashlib, hmac, struct

TF = VI["twoFactor"]
UTC = "(now() at time zone 'utc')"
reset()

def totp(secret, shift=0):
    k = base64.b32decode(secret + "=" * (-len(secret) % 8)); h = hmac.new(k, struct.pack(">Q", int(time.time()) // 30 + shift), hashlib.sha1).digest(); o = h[-1] & 15
    return str((struct.unpack(">I", h[o:o + 4])[0] & 0x7FFFFFFF) % 10**6).zfill(6)
def fresh(user):  # 같은 30초 안에서 다시 시험할 수 있게 '쓴 코드' 표시를 지운다
    q(f"update \"User\" set \"totpLastStep\"=null where id='{user}'"); q('delete from "RateLimit"')
def password_step(email, pw):
    c = Client(); s, loc, p = c.submit("/vi/login", ('name="email"',), [("email", email), ("password", pw)])
    for ck in c.jar: ck.secure = False
    return c, loc
VP = "/vi/login/verify"; CF = ('name="code"',)

print("── 2단계 로그인")
E1 = "two@e2e8.test"; c1 = signup("CANDIDATE", E1); U1 = q(f"select id from \"User\" where email='{E1}'")[0]["id"]; PW1 = "First-pass1"
def begin(c, pw): 
    s, _, page = c.get("/vi/account"); return post_form(c, "/vi/account", c.find_form(page.replace(TF["turnOn"], "TURN_ON"), ("TURN_ON",)), [("password", pw)])
_, _, p = begin(c1, "nope"); check("1 setup needs the password", TF["errors"]["password"] in alert(p), alert(p))
begin(c1, PW1); page = c1.get("/vi/account")[2]
sec = re.search(r'select-all">([A-Z2-7 ]+)<', page).group(1).replace(" ", ""); db = q(f"select \"totpSecret\" s,\"totpEnabledAt\" e from \"User\" where id='{U1}'")[0]
check("2 QR and key shown; stored encrypted, not on yet", "data:image/png;base64" in page and len(sec) == 32 and sec not in db["s"] and db["e"] is None)
check("3 an unfinished setup does not lock anyone out", can_login(E1, PW1))
def confirm(code): return act(c1, "/vi/account", CF, [("code", code)])
_, _, p = confirm("000000"); check("4 wrong code refused", TF["errors"]["code"] in alert(p), alert(p))
other = Client(); other.login(E1, PW1)
_, _, p = confirm(totp(sec)); codes = re.findall(r"<li[^>]*>([a-z2-9]{5}-[a-z2-9]{5})</li>", p)
check("5 on: 10 recovery codes once, other devices out", len(codes) == 10 and codes[0] not in c1.get("/vi/account")[2] and redirected(*[other.get("/vi/account")[i] for i in (0, 2)]) and codes[0] not in json.dumps(q('select * from "RecoveryCode"')))
c2, loc = password_step(E1, PW1); check("6 password alone gives no session", loc.endswith(VP) and redirected(*[c2.get("/vi/account")[i] for i in (0, 2)]) and "kb_session" not in [k.name for k in c2.jar])
_, _, p = act(c2, VP, CF, [("code", totp(sec))]); check("7 a used code is refused", TF["errors"]["code"] in alert(p), alert(p))
fresh(U1); s, loc, _ = act(c2, VP, CF, [("code", totp(sec))])
for ck in c2.jar: ck.secure = False
check("8 correct code signs in", s == 303 and "dashboard" in loc and 'name="email"' in c2.get("/vi/account")[2])
c3, _ = password_step(E1, PW1); s, loc, _ = act(c3, VP, CF, [("code", codes[0].upper())]); check("9 recovery code works once and is reported", s == 303 and notif("RECOVERY_USED", [U1]) == 1)
c4, _ = password_step(E1, PW1); _, _, p = act(c4, VP, CF, [("code", codes[0])]); check("10 not twice", TF["errors"]["code"] in alert(p))
q('delete from "RateLimit"')
for i in range(5): _, _, p = act(c4, VP, CF, [("code", "111111")])
fresh(U1); _, _, p = act(c4, VP, CF, [("code", totp(sec))]); check("11 five tries, then start over", TF["errors"]["expired"] in alert(p), alert(p))
_, _, p = Client().submit(VP, CF, [("code", totp(sec))]); check("12 no challenge, no entry", TF["errors"]["expired"] in alert(p))
t0 = int(time.time() * 1000) - 1000; act(Client(), "/vi/forgot", ('name="email"',), [("email", E1)]); tk = token_from_mail(E1, t0); act(Client(), f"/vi/reset?t={tk}", ('name="t"',), [("password", "Second-pass2"), ("confirm", "Second-pass2")])
c5, loc = password_step(E1, "Second-pass2"); check("13 a password reset does not skip the second step", loc.endswith(VP))
admin = Client(); admin.login(ADMIN_EMAIL, ADMIN_PW); MU = f"/vi/admin/users?q={E1}"; RF = (TF["adminReset"], f'value="{U1}"'); f = admin.find_form(admin.get(MU)[2], RF)
post_form(c2, MU, f, [("note", "hack")]); check("14 only an admin can reset it", q(f"select \"totpEnabledAt\" e from \"User\" where id='{U1}'")[0]["e"] is not None)
act(admin, MU, RF, [("note", "called")]); check("15 admin reset: password works again, member told", can_login(E1, "Second-pass2") and notif("TWO_FACTOR_OFF", [U1]) == 1 and n1(f"select count(*)::int n from \"RecoveryCode\" where \"userId\"='{U1}'") == 0)
AID = q(f"select id from \"User\" where email='{ADMIN_EMAIL}'")[0]["id"]

print("── 운영자 필수")
# 같은 빌드를 ADMIN_2FA 없이 다른 포트에 한 번 더 띄워 확인한다
e = {k: v for k, v in os.environ.items() if k != "ADMIN_2FA"}; e["ADMIN_2FA"] = "required"
srv = subprocess.Popen([os.path.join(os.path.dirname(NODE), "npx"), "next", "start", "-p", "3002"], cwd=ROOT, env=e, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
try:
    def up():
        try: return urllib.request.urlopen("http://localhost:3002/api/health", timeout=2).status == 200
        except Exception: return False
    wait(up, 30)
    def at2(c, path): return c._open(urllib.request.Request("http://localhost:3002" + path))
    s, loc, pg = at2(admin, "/ko/admin/users"); check("16 admin pages stay closed until it is on", E1 not in pg and "setup=2fa" in (loc or "") + pg)
    check("17 the account page still opens", "2단계 로그인" in text(at2(admin, "/ko/account?setup=2fa")[2]))
    q(f"update \"User\" set \"totpEnabledAt\"=now() where id='{AID}'"); check("18 open once it is on", E1 in at2(admin, "/ko/admin/users")[2]); q(f"update \"User\" set \"totpEnabledAt\"=null where id='{AID}'")
finally:
    import signal; os.killpg(srv.pid, signal.SIGTERM); srv.wait(10)

print("── 스캔 이력서")
P1 = q(f"select id from \"CandidateProfile\" where \"userId\"='{U1}'")[0]["id"]; c1 = Client(); c1.login(E1, "Second-pass2"); q(f"update \"User\" set name='Nguyễn E Tám' where id='{U1}'")
subprocess.run(["pdftoppm", "-r", "150", "-png", "-singlefile", f"{FILES}/cv.pdf", f"{WORK}/photo"], check=True)
def cvup(data, name):
    s, _, b = c1._open(urllib.request.Request(BASE + "/api/cv", data=data, method="POST", headers={"x-name": name, "Origin": BASE})); return s, (json.loads(b) if b.startswith("{") else b)
t = time.time(); s, b = cvup(open(f"{WORK}/photo.png", "rb").read(), "photo.png"); took = time.time() - t
r = q(f"select \"cvText\" t,\"highestEdu\" e,\"experienceMonths\" x from \"CandidateProfile\" where id='{P1}'")[0]
check(f"19 a photo of a resume is read ({took:.0f}s)", s == 200 and "CNC" in (r["t"] or "") and r["x"] == 36, (s, b, r))
check("20 personal details removed from the photo's text", not any(x in r["t"] for x in ("Tám", "1998", "0912", "secret", "Bí Mật", "Bi Mat")), r["t"][:300])
# 글자가 그림으로만 들어 있는 PDF
png = open(f"{WORK}/photo.png", "rb").read()
subprocess.run(["pdftoppm", "-r", "110", "-jpeg", "-singlefile", f"{FILES}/cv.pdf", f"{WORK}/scan"], check=True); jpg = open(f"{WORK}/scan.jpg", "rb").read()

w, h = struct.unpack(">II", png[16:24]); w, h = round(w * 110 / 150), round(h * 110 / 150)
objs = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>", b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>",
        f"<</Type/XObject/Subtype/Image/Width {w}/Height {h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length {len(jpg)}>>stream\n".encode() + jpg + b"\nendstream", b"<</Length 30>>stream\nq 595 0 0 842 0 0 cm /I Do Q  \nendstream"]
pdf = b"%PDF-1.4\n"; off = []
for i, o in enumerate(objs, 1): off.append(len(pdf)); pdf += f"{i} 0 obj".encode() + o + b"endobj\n"
x = len(pdf); pdf += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n".encode() + b"".join(f"{o:010d} 00000 n \n".encode() for o in off) + f"trailer<</Size {len(objs)+1}/Root 1 0 R>>\nstartxref\n{x}\n%%EOF".encode()
q(f"update \"CandidateProfile\" set \"cvText\"=null where id='{P1}'"); s, b = cvup(pdf, "scan.pdf"); r = q(f"select \"cvText\" t from \"CandidateProfile\" where id='{P1}'")[0]; check("21 a scanned PDF is read too", s == 200 and "CNC" in (r["t"] or ""), (s, b))
big = bytearray(png[:200]); big[16:24] = struct.pack(">II", 40000, 40000); check("22 oversized images are refused before decoding", cvup(bytes(big), "big.png")[0] == 415)
check("23 a blank page has no text", cvup(open(f"{FILES}/scan.pdf", "rb").read(), "blank.pdf")[0] == 422)

print("── 메시지 첨부")
cand = Client(); cand.login("demo.candidate@example.com", PW); univ = Client(); univ.login("demo.university@example.com", PW); co = Client(); co.login("demo.company.kr@example.com", PW); anon = Client()
q(f"update \"Application\" set status='ACCEPTED' where id='{APP_UNIV}'"); TH = f"/vi/messages/app/{APP_UNIV}"
def attach(c, data, name="hop-dong.pdf", id=APP_UNIV, origin=BASE): return c._open(urllib.request.Request(BASE + f"/api/messages/attachments?kind=app&id={id}", data=data, method="POST", headers={"x-name": urllib.request.quote(name), **({"Origin": origin} if origin else {})}))[0]
check("24 guards", [attach(anon, PDF), attach(co, PDF), attach(cand, PDF, origin=None), attach(cand, PDF, origin="https://evil.test"), attach(cand, b"<html>"), attach(cand, PDF, id="nope")] == [403, 403, 403, 403, 415, 403])
n0 = notif("MESSAGE_NEW", members(UNIV)); check("25 sent, other side notified", attach(cand, PDF, "Hợp đồng.pdf") == 200 and notif("MESSAGE_NEW", members(UNIV)) == n0 + 1)
a = q("select id,file from \"MessageAttachment\"")[0]; AU = f"/api/messages/attachments/{a['id']}"
check("26 both sides see it, nobody else", [raw_get(x, AU)[0] for x in (cand, univ, co, admin, anon)] == [200, 200, 404, 404, 404] and "Hợp đồng.pdf" in univ.get(TH)[2] and "📎 Hợp đồng.pdf" in html.unescape(univ.get("/vi/messages")[2]))
DF = (f'value="{a["id"]}"',); f = cand.find_form(cand.get(TH)[2], DF); post_form(univ, TH, f); check("27 only the sender can delete it", os.path.exists(f"{DATA}/{a['file']}"))
post_form(cand, TH, f); check("28 deleted: file gone, name stays", not os.path.exists(f"{DATA}/{a['file']}") and raw_get(univ, AU)[0] == 404 and VI["attach"]["deleted"] in html.unescape(univ.get(TH)[2]))
attach(univ, PDF, "giay-bao.pdf"); q(f"update \"Application\" set status='WITHDRAWN' where id='{APP_UNIV}'"); b2 = q("select id from \"MessageAttachment\" where file is not null")[0]["id"]
check("29 closed thread: no new files, old ones still open", attach(cand, PDF) == 409 and raw_get(cand, f"/api/messages/attachments/{b2}")[0] == 200); q(f"update \"Application\" set status='ACCEPTED' where id='{APP_UNIV}'")
# 탈퇴하면 대화 파일도 지워진다
q(f"insert into \"Application\" (id,\"candidateId\",\"oppType\",\"oppId\",\"orgId\",status,\"updatedAt\") values ('e2e12app','{P1}','UNIV_PROGRAM','{PROGRAM_FREE}','{UNIV}','SCREENING',now())"); attach(c1, PDF, id="e2e12app"); attach(univ, PDF, id="e2e12app")
fs = [r["file"] for r in q("select a.file from \"MessageAttachment\" a join \"Message\" m on m.id=a.\"messageId\" where m.\"applicationId\"='e2e12app'")]
G = VI["guide"]
print("── 첫 이용 안내")
pg = html.unescape(c1.get("/vi/dashboard")[2]); check("30 new candidate sees the guide", G["title"] in pg and G["steps"]["score"]["title"] in pg)
act(c1, "/vi/dashboard", (G["hide"],)); check("31 hidden for good", G["steps"]["score"]["title"] not in text(c1.get("/vi/dashboard")[2]))
o1 = signup("COMPANY", "own@e2e8.test", [("orgNameKo", "E2E8 회사"), ("country", "KR"), ("region", "서울"), ("bizRegNo", "111-22-33333")]); pg = html.unescape(text(o1.get("/vi/dashboard")[2])); check("32 new company starts with documents", G["steps"]["docs"]["body"] in pg and G["steps"]["publish"]["title"] in pg)
la = Client(); la.login("demo.labor@example.com", PW); check("33 labor agents are not told to post jobs", G["steps"]["posting"]["title"] not in text(la.get("/vi/dashboard")[2]))
s, loc, p = act(c1, "/vi/account", ('name="confirm"', 'name="lang"'), [("password", "Second-pass2"), ("confirm", "on")]); check("34 leaving deletes files sent both ways", s == 303 and len(fs) == 2 and not any(os.path.exists(f"{DATA}/{x}") for x in fs), (s, fs))
for l in ("ko", "vi", "en"):
    bad = [x for x in ("/login/verify", "/login") if anon.get(f"/{l}{x}")[0] != 200] + [x for x in ("/account", "/dashboard", "/matches") if cand.get(f"/{l}{x}")[0] != 200] + [x for x in ("/admin/users", "/account") if admin.get(f"/{l}{x}")[0] != 200]; check(f"35 pages render in {l}", not bad, bad)
reset(); summary()
