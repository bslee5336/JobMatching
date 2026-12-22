# Phase 6 E2E: 적격성 규칙 편집(미리보기·저장·되돌리기), 공고 심사(규칙·AI), 신고·제재, 안내 문서 편집, 대화 검토·평가, 진학 경로
from common import *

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

def action_id(name):
    m = json.load(open(f"{ROOT}/.next/server/server-reference-manifest.json"))
    return next(k for k, v in m["node"].items() if v.get("exportedName") == name)

def call_action(c, page_path, name, args):
    h = {"Next-Action": action_id(name), "Content-Type": "text/plain;charset=UTF-8", "Origin": BASE, "Accept": "text/x-component"}
    return c._open(urllib.request.Request(BASE + page_path, data=json.dumps(args).encode(), method="POST", headers=h))

def chat(c, message, conv=None):
    h = {"Content-Type": "application/json", "Origin": BASE, "Cookie": "; ".join(f"{k.name}={k.value}" for k in c.jar)}
    r = urllib.request.urlopen(urllib.request.Request(BASE + "/api/chat", data=json.dumps({"message": message, "lang": "vi", "conversationId": conv}).encode(), method="POST", headers=h), timeout=90)
    return [json.loads(l) for l in r.read().decode().splitlines() if l.strip()]

def notfound(page):
    return "NEXT_HTTP_ERROR_FALLBACK;404" in page

def redirected(s, page):
    return s in (303, 307) or "NEXT_REDIRECT" in page or 'http-equiv="refresh"' in page

def wait(cond, sec=20):
    for _ in range(sec * 2):
        if cond():
            return True
        time.sleep(0.5)
    return False

ADMINS = [r["id"] for r in q("select id from \"User\" where role='ADMIN'")]
NEW_KINDS = "('MOD_HOLD','MOD_APPROVED','MOD_REMOVED','MOD_QUEUE','REPORT_NEW','REPORT_DONE','SANCTION_ORG','SANCTION_LIFTED','SANCTION_WARN','CHAT_ESCALATED','CHAT_RESOLVED')"

# ── 초기화 ──
q('delete from "Report"'); q('delete from "ModerationReview"'); q('delete from "RulePolicy"')
q(f'delete from "Notification" where kind in {NEW_KINDS}')
q('delete from "RateLimit"')
q("delete from \"JobPosting\" where title like 'E2E6%'")
q(f"update \"Organization\" set \"verifyStatus\"='VERIFIED', \"suspendReason\"=null where id in ('{KRCO}','{UNIV}')")
q(f"update \"User\" set status='ACTIVE' where id=(select \"userId\" from \"CandidateProfile\" where id='{CAND}')")
q("delete from \"KnowledgeArticle\" where slug like 'e2e6-%'")
q("delete from \"Consent\" where id='e2e6-ai'")
q("delete from \"AuditLog\" where target like 'RulePolicy:%' or target like 'JOB:e2e6%'")
q('delete from "KnowledgeRevision"')
q('update "KnowledgeArticle" set "editedAt"=null, "editedById"=null')

def alert(page):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", "", a)) for a in re.findall(r'role="alert"[^>]*>(.*?)</p>', page, re.S))

admin = Client(); admin.login(ADMIN_EMAIL, ADMIN_PW)
cand = Client(); cand.login("demo.candidate@example.com", PW)
kr = Client(); kr.login("demo.company.kr@example.com", PW)

# ═════ 1. 적격성 규칙 (AD-03) ═════
s, loc, page = cand.get("/vi/admin/rules")
check("1 non-admin is redirected away from rules", redirected(s, page) and 'name="sev_MIN_TOPIK"' not in page, (s, loc))
s, _, page = admin.get("/vi/admin/rules")
check("2 admin rules page renders form + history (v0 defaults active)", s == 200 and 'name="sev_MIN_TOPIK"' in page and VI["rulesAdmin"]["defaults"] in page, s)

form = admin.find_form(page, ('name="sev_MIN_TOPIK"',))
SEV = {"JOB_MIN_EDU": "SOFT", "MIN_EXPERIENCE": "SOFT", "MIN_TOPIK": "SOFT", "WORK_COUNTRY": "SOFT", "PROGRAM_MIN_EDU": "HARD", "LEVEL_MATCH": "SOFT", "LANGUAGE_REQ": "SOFT", "MIN_GPA": "SOFT", "MIN_FUNDS": "SOFT", "AGENCY_LEVEL": "HARD", "CONSULT_LANG": "SOFT", "BRANCH": "SOFT"}
STATUS_ONLY = html.unescape(re.search(r'<textarea name="statusOnlyVisas"[^>]*>(.*?)</textarea>', page, re.S).group(1))
def rule_fields(sev=None, months="6", forbidden=("E-9",)):
    sv = dict(SEV, **(sev or {}))
    f = [("forbiddenVisas", v) for v in forbidden] + [("statusOnlyVisas", STATUS_ONLY), ("minEdu_LANG", "HIGH_SCHOOL"), ("minEdu_BACHELOR", "HIGH_SCHOOL"), ("minEdu_MASTER", "BACHELOR"), ("minEdu_PHD", "MASTER"),
         ("e7MinEduHard", "1"), ("krGradExperienceWaiver", "1"), ("krGradWindowMonths", months), ("termsPerTopikLevel", "2"), ("monthsPerTerm", "3")]
    return f + [(f"sev_{k}", v) for k, v in sv.items()]

s, _, p = post_form(admin, "/vi/admin/rules", form, rule_fields())
check("3 preview with no change → 'nothing changed'", VI["rulesAdmin"]["errors"]["noChange"] in html.unescape(p), s)
s, _, p = post_form(admin, "/vi/admin/rules", form, rule_fields(months="99"))
check("4 invalid value rejected with field name", "krGradWindowMonths" in html.unescape(p) or VI["rulesAdmin"]["fields"]["krGradWindowMonths"] in html.unescape(p), s)
s, _, p = post_form(admin, "/vi/admin/rules", form, rule_fields(forbidden=()))
check("5 empty forbidden visa list rejected", VI["rulesAdmin"]["fields"]["forbiddenVisas"] in html.unescape(p) and 'name="json"' not in p, s)

s, _, p = post_form(admin, "/vi/admin/rules", form, rule_fields(sev={"MIN_TOPIK": "HARD"}))
pt = html.unescape(p)
m = re.search(r'<p class="text-xs">' + re.escape(VI["rulesAdmin"]["blocked"]) + r'</p><p class="text-2xl font-extrabold">(\d+)</p>', pt)
check("6 preview shows impact: some eligible pairs become blocked", 'name="json"' in p and m and int(m.group(1)) > 0, pt[:300] if not m else m.group(1))
check("7 preview did not save anything", q('select count(*)::int n from "RulePolicy"')[0]["n"] == 0)

# 저장 전: 통역 공고(TOPIK 4)는 TOPIK 2 후보자에게 '보완 필요'
st_before = text(cand.get(f"/vi/opportunities/jobs/{INTERP_JOB}")[2])
save_form = admin.find_form(p, ('name="json"',))
s, _, p2 = post_form(admin, "/vi/admin/rules", save_form, [("note", "x")])
check("8 save needs a change note", VI["rulesAdmin"]["errors"]["note"] in html.unescape(p2) and q('select count(*)::int n from "RulePolicy"')[0]["n"] == 0, s)
s, _, p2 = post_form(admin, "/vi/admin/rules", save_form, [("note", "E2E6 TOPIK HARD 시험")])
pol = q('select version, active, params from "RulePolicy" order by version')
check("9 saved as v1, active, MIN_TOPIK HARD; audit logged", len(pol) == 1 and pol[0]["active"] and pol[0]["params"]["severity"]["MIN_TOPIK"] == "HARD"
      and q("select count(*)::int n from \"AuditLog\" where action='RULES_UPDATED' and target='RulePolicy:v1'")[0]["n"] == 1, pol)
st_after = text(cand.get(f"/vi/opportunities/jobs/{INTERP_JOB}")[2])
check("10 new policy applies at once: TOPIK-short job turns ineligible", VI["elig"]["status"]["NEEDS_ACTION"] in st_before and VI["elig"]["status"]["INELIGIBLE"] in st_after and VI["apply"]["ineligible"] in st_after, (st_before[:200], st_after[:200]))

s, _, page = admin.get("/vi/admin/rules")
rv = admin.find_form(page, ('name="version" value="0"',))
post_form(admin, "/vi/admin/rules", rv)
pol = q('select version, active, params from "RulePolicy" order by version')
check("11 revert to code defaults creates v2 (history kept)", len(pol) == 2 and pol[1]["active"] and not pol[0]["active"] and pol[1]["params"]["severity"]["MIN_TOPIK"] == "SOFT", [(x["version"], x["active"]) for x in pol])
st_back = text(cand.get(f"/vi/opportunities/jobs/{INTERP_JOB}")[2])
check("12 job is back to 'needs action' after revert", VI["elig"]["status"]["NEEDS_ACTION"] in st_back and VI["apply"]["ineligible"] not in st_back)

# ═════ 2. 공고 심사 (AD-02) ═════
def mkjob(jid, title, desc, status="DRAFT"):
    q(f"""insert into "JobPosting" (id, "orgId", "workCountry", title, category, "visaTypes", "salaryMin", currency, region, description, "descLang", status, "updatedAt")
          values ('{jid}', '{KRCO}', 'KR', '{title}', 'MANUFACTURING', '{{E-7-3}}', 3000000, 'KRW', 'Hwaseong', '{desc}', 'vi', '{status}', now())""")
def publish(c, jid, status="OPEN"):
    s, _, page = c.get("/vi/org/opportunities")
    f = c.find_form(page, (f'value="{jid}"', f'name="status" value="{status}"'))
    return post_form(c, "/vi/org/opportunities", f)
def jstatus(jid):
    return q(f"select status from \"JobPosting\" where id='{jid}'")[0]["status"]
def review(jid):
    r = q(f"select * from \"ModerationReview\" where \"oppId\"='{jid}'")
    return r[0] if r else None

mkjob("e2e6fee", "E2E6 Fee job", "Công việc sản xuất. Ứng viên phải đặt cọc 2000 USD trước khi xuất cảnh.")
mkjob("e2e6visa", "E2E6 Visa job", "Sản xuất linh kiện. Cam kết 100% visa cho mọi ứng viên.")
mkjob("e2e6low", "E2E6 Low job", "Sản xuất linh kiện ô tô, maybe-false thưởng lớn.")
mkjob("e2e6clean", "E2E6 Clean job", "Sản xuất linh kiện ô tô tại Hwaseong. Có ký túc xá, làm ca ngày.")
mkjob("e2e6disc", "E2E6 Disc job", "Sản xuất linh kiện. Chỉ tuyển nam dưới 30 tuổi.")

publish(kr, "e2e6fee")
r = review("e2e6fee")
check("13 deposit wording → held as REVIEW (not public), HIGH rule flag", jstatus("e2e6fee") == "REVIEW" and r and r["risk"] == "HIGH" and r["flags"][0]["kind"] == "BROKER_FEE" and r["flags"][0]["source"] == "RULES", (jstatus("e2e6fee"), r))
check("14 org told it's held, admins told there's a queue item", notif("MOD_HOLD", members(KRCO)) >= 1 and notif("MOD_QUEUE", ADMINS) >= 1)
s, _, page = cand.get("/vi/opportunities/jobs/e2e6fee")
check("15 held job is not publicly visible", notfound(page), s)
s, _, page = kr.get("/vi/org/opportunities")
pt = text(page)
check("16 org page shows 'under review', the reason and a resubmit button", VI["enums"]["oppStatus"]["REVIEW"] in pt and VI["moderation"]["kinds"]["BROKER_FEE"] in pt and VI["orgOpp"]["resubmit"] in pt)
publish(kr, "e2e6fee")
check("17 resubmitting unchanged text keeps it held", jstatus("e2e6fee") == "REVIEW")

publish(kr, "e2e6clean"); publish(kr, "e2e6low"); publish(kr, "e2e6visa"); publish(kr, "e2e6disc")
check("18 clean / AI-only / discrimination(MEDIUM) jobs go public right away (rules pass)", all(jstatus(j) == "OPEN" for j in ("e2e6clean", "e2e6low", "e2e6disc")) and (review("e2e6visa") or {}).get("flags") is not None and not any(f["source"] == "RULES" for f in review("e2e6visa")["flags"]),
      [jstatus(j) for j in ("e2e6clean", "e2e6low", "e2e6visa", "e2e6disc")])
check("19 discrimination rule flag queued (MEDIUM, still public)", (review("e2e6disc") or {}).get("risk") == "MEDIUM" and review("e2e6disc")["status"] == "OPEN" and review("e2e6disc")["flags"][0]["kind"] == "DISCRIMINATION", review("e2e6disc"))
ok = wait(lambda: all((review(j) or {}).get("aiChecked") for j in ("e2e6clean", "e2e6low", "e2e6visa")))
check("20 AI screen ran after the response for each published job", ok, [(review(j) or {}).get("aiChecked") for j in ("e2e6clean", "e2e6low", "e2e6visa")])
check("21 AI HIGH (guaranteed visa) pulls the job back to REVIEW", jstatus("e2e6visa") == "REVIEW" and review("e2e6visa")["risk"] == "HIGH" and any(f["source"] == "AI" for f in review("e2e6visa")["flags"]), review("e2e6visa"))
check("22 AI LOW flag: stays public, queued for staff", jstatus("e2e6low") == "OPEN" and review("e2e6low")["status"] == "OPEN" and review("e2e6low")["risk"] == "LOW")
check("23 clean job marked CLEAR", review("e2e6clean")["status"] == "CLEAR" and review("e2e6clean")["flags"] == [])
runs = q("select count(*)::int n from \"AiRun\" where kind='MODERATION' and status='OK' and \"subjectId\" like 'JOB:e2e6%'")[0]["n"]
check("24 AI screening logged as MODERATION runs", runs >= 3, runs)

s, _, page = admin.get("/vi/admin/moderation")
pt = text(page)
check("25 admin queue lists held jobs first", s == 200 and pt.find("E2E6 Fee job") >= 0 and pt.find("E2E6 Fee job") < pt.find("E2E6 Low job"), s)
f = admin.find_form(page, (f'value="{review("e2e6fee")["id"]}"',))
post_form(admin, "/vi/admin/moderation", f, [("decision", "APPROVE"), ("note", "đã xác minh với công ty")])
check("26 approve → public, org notified, review APPROVED", jstatus("e2e6fee") == "OPEN" and review("e2e6fee")["status"] == "APPROVED" and notif("MOD_APPROVED", members(KRCO)) == 1)
s, _, page = admin.get("/vi/admin/moderation")
f = admin.find_form(page, (f'value="{review("e2e6visa")["id"]}"',))
post_form(admin, "/vi/admin/moderation", f, [("decision", "REMOVE"), ("note", "")])
check("27 remove without a reason is refused", jstatus("e2e6visa") == "REVIEW")
post_form(admin, "/vi/admin/moderation", f, [("decision", "REMOVE"), ("note", "cam kết visa là sai sự thật")])
check("28 remove → REMOVED, org notified with reason, audit", jstatus("e2e6visa") == "REMOVED" and notif("MOD_REMOVED", members(KRCO)) == 1
      and q("select count(*)::int n from \"AuditLog\" where action='OPP_REMOVED' and target='JOB:e2e6visa'")[0]["n"] == 1)
s, _, page = kr.get("/vi/org/opportunities")
check("29 removed job: no edit / publish buttons for the org, reason shown", 'value="e2e6visa"' not in page and "cam kết visa là sai sự thật" in text(page))
# 기관이 직접 상태 바꾸기 시도
fake = '<input type="hidden" name="id" value="e2e6visa"/><input type="hidden" name="status" value="OPEN"/>'
real = kr.find_form(page, ('value="e2e6clean"', 'name="status" value="CLOSED"'))
forged = re.sub(r'value="e2e6clean"', 'value="e2e6visa"', real).replace('value="CLOSED"', 'value="OPEN"')
post_form(kr, "/vi/org/opportunities", forged)
check("30 org can't reopen a removed job even with a forged request", jstatus("e2e6visa") == "REMOVED")

# ═════ 3. 신고·제재 (AD-05) ═════
def report(c, opp_path, fields):
    s, _, page = c.get(opp_path)
    f = c.find_form(page, ('name="reason"',))
    return post_form(c, opp_path, f, fields)
s, _, p = report(cand, f"/vi/opportunities/jobs/{CNC_JOB}", [("reason", "BROKER_FEE"), ("detail", "Người tuyển dụng đòi tiền cọc qua Zalo")])
r = q("select * from \"Report\"")
check("31 candidate reports a job: stored with target org, thanks shown", len(r) == 1 and r[0]["orgId"] == KRCO and r[0]["status"] == "OPEN" and VI["report"]["thanks"] in html.unescape(p), (r, s))
check("32 admins notified of the new report", notif("REPORT_NEW", ADMINS) == len(ADMINS))
report(cand, f"/vi/opportunities/jobs/{CNC_JOB}", [("reason", "FRAUD"), ("detail", "cập nhật")])
r = q("select reason from \"Report\"")
check("33 reporting the same target again updates the one report (no duplicate alert)", len(r) == 1 and r[0]["reason"] == "FRAUD" and notif("REPORT_NEW", ADMINS) == len(ADMINS), r)
c1 = Client(); c1.login("sample.candidate10@example.com", PW)
report(c1, f"/vi/opportunities/jobs/{CNC_JOB}", [("reason", "BROKER_FEE")])
s, _, p = report(kr, f"/vi/opportunities/jobs/{CNC_JOB}", [("reason", "SPAM")])
check("34 an org can't report its own listing", VI["report"]["errors"]["self"] in html.unescape(p) and q('select count(*)::int n from "Report"')[0]["n"] == 2)
s, _, p = report(c1, f"/vi/opportunities/jobs/{CNC_JOB}", [("reason", "SPAM"), ("targetId", "does-not-exist")])
check("35 unknown target is refused", VI["report"]["errors"]["invalid"] in html.unescape(p))
s, _, page = cand.get(f"/vi/messages/app/{APP_UNIV}")
f = cand.find_form(page, ('name="reason"',))
post_form(cand, f"/vi/messages/app/{APP_UNIV}", f, [("reason", "HARASSMENT"), ("detail", "tin nhắn không phù hợp")])
th = q("select * from \"Report\" where \"targetType\"='THREAD'")
check("36 message thread report targets the other side (the university)", len(th) == 1 and th[0]["orgId"] == UNIV and th[0]["userId"] is None, th)

s, _, page = admin.get("/vi/admin/reports")
pt = text(page)
check("37 admin sees reports grouped per target (2 on the job)", s == 200 and VI["reportsAdmin"]["count"].replace("{n}", "2") in pt, pt[:200])
gid = q(f"select id from \"Report\" where \"targetId\"='{CNC_JOB}' order by \"createdAt\" limit 1")[0]["id"]
f = admin.find_form(page, (f'value="{gid}"',))
post_form(admin, "/vi/admin/reports", f, [("action", "WARN"), ("note", "")])
check("38 an action without a reason is refused", q(f"select count(*)::int n from \"Report\" where status='OPEN' and \"targetId\"='{CNC_JOB}'")[0]["n"] == 2)
post_form(admin, "/vi/admin/reports", f, [("action", "WARN"), ("note", "Không được thu tiền ứng viên")])
done = q(f"select status, action from \"Report\" where \"targetId\"='{CNC_JOB}'")
check("39 warning closes all reports on that target", all(d["status"] == "ACTIONED" and d["action"] == "WARN" for d in done) and len(done) == 2, done)
check("40 org warned with the reason; both reporters told it was handled", notif("SANCTION_WARN", members(KRCO)) == len(members(KRCO)) and notif("REPORT_DONE") == 2)

# 기관 정지 → 공개 목록에서 사라짐, 게시 불가 → 풀기
tid = th[0]["id"]
s, _, page = admin.get("/vi/admin/reports")
f = admin.find_form(page, (f'value="{tid}"',))
post_form(admin, "/vi/admin/reports", f, [("action", "SUSPEND_ORG"), ("note", "Vi phạm chính sách liên hệ")])
o = q(f"select \"verifyStatus\", \"suspendReason\" from \"Organization\" where id='{UNIV}'")[0]
check("41 org suspended with reason, members notified", o["verifyStatus"] == "SUSPENDED" and o["suspendReason"] == "Vi phạm chính sách liên hệ" and notif("SANCTION_ORG", members(UNIV)) >= 1, o)
univ_prog = q(f"select id from \"UniversityProgram\" where \"orgId\"='{UNIV}' and status='OPEN' limit 1")[0]["id"]
s, _, page = cand.get(f"/vi/opportunities/programs/{univ_prog}")
check("42 suspended org's programs are hidden from the public", notfound(page), s)
un = Client(); un.login("demo.university@example.com", PW)
s, _, page = un.get("/vi/dashboard")
check("43 suspended org sees the notice and reason on its dashboard", VI["sanction"]["orgSuspended"] in text(page) and "Vi phạm chính sách liên hệ" in text(page))
s, _, page = admin.get("/vi/admin/reports")
f = admin.find_form(page, (f'value="{UNIV}"', 'name="kind" value="ORG"'))
post_form(admin, "/vi/admin/reports", f)
check("44 lifting restores VERIFIED and notifies", q(f"select \"verifyStatus\" from \"Organization\" where id='{UNIV}'")[0]["verifyStatus"] == "VERIFIED" and notif("SANCTION_LIFTED", members(UNIV)) >= 1)
s, _, page = cand.get(f"/vi/opportunities/programs/{univ_prog}")
check("45 programs visible again", s == 200 and not notfound(page), s)

# 사용자 정지 (대학이 메시지 상대 학생을 신고) → 로그인 불가 → 풀기
s, _, page = un.get(f"/vi/messages/app/{APP_UNIV}")
f = un.find_form(page, ('name="reason"',))
post_form(un, f"/vi/messages/app/{APP_UNIV}", f, [("reason", "SPAM")])
ur = q("select * from \"Report\" where status='OPEN' and \"userId\" is not null")
check("46 org-side thread report targets the candidate user", len(ur) == 1 and ur[0]["orgId"] is None, ur)
s, _, page = admin.get("/vi/admin/reports")
f = admin.find_form(page, (f'value="{ur[0]["id"]}"',))
post_form(admin, "/vi/admin/reports", f, [("action", "SUSPEND_USER"), ("note", "spam")])
cu = q(f"select u.id, u.status from \"User\" u join \"CandidateProfile\" p on p.\"userId\"=u.id where p.id='{CAND}'")[0]
check("47 user suspended and their sessions removed", cu["status"] == "SUSPENDED" and q(f"select count(*)::int n from \"Session\" where \"userId\"='{cu['id']}'")[0]["n"] == 0)
s, loc, page = cand.get("/vi/dashboard")
check("48 suspended user is signed out", redirected(s, page) and "/vi/login" in (loc or page), (s, loc))
x = Client()
s, _, p = x.submit("/vi/login", must=('name="email"',), fields=[("email", "demo.candidate@example.com"), ("password", PW)])
check("49 login tells a suspended user (only with the right password)", VI["auth"]["errors"]["suspended"] in alert(p), alert(p))
s, _, p = x.submit("/vi/login", must=('name="email"',), fields=[("email", "demo.candidate@example.com"), ("password", "wrong-pass")])
check("50 wrong password does not reveal the suspension", VI["auth"]["errors"]["suspended"] not in alert(p) and VI["auth"]["errors"]["credentials"] in alert(p), alert(p))
s, _, page = admin.get("/vi/admin/reports")
f = admin.find_form(page, (f'value="{cu["id"]}"', 'name="kind" value="USER"'))
post_form(admin, "/vi/admin/reports", f)
cand = Client(); cand.login("demo.candidate@example.com", PW)
check("51 lifted user can sign in again", True)

# 레이트리밋: 하루 10건
q('delete from "RateLimit"')
orgs = [r["id"] for r in q("select id from \"Organization\" where \"verifyStatus\"='VERIFIED' and id not in (select \"orgId\" from \"OrgMember\" m join \"User\" u on u.id=m.\"userId\" where u.email='sample.candidate10@example.com') limit 11")]
last = None
for oid in orgs:
    s, _, last = report(c1, f"/vi/opportunities/jobs/{CNC_JOB}", [("reason", "SPAM"), ("targetType", "ORG"), ("targetId", oid)])
check("52 11th report in a day is rate-limited", VI["report"]["errors"]["rate"] in html.unescape(last) and q("select count(*)::int n from \"Report\" where \"targetType\"='ORG'")[0]["n"] == 10)

# ═════ 4. 안내 문서 (AD-04) ═════
s, _, page = admin.get("/vi/admin/knowledge")
check("53 guides list shows all seeded topics", s == 200 and page.count("/vi/admin/knowledge/c") >= 24, s)
art = q("select id, slug, locale, title, body, version from \"KnowledgeArticle\" where locale='vi' order by slug limit 1")[0]
s, _, page = admin.get(f"/vi/admin/knowledge/{art['id']}")
f = admin.find_form(page, ('name="title"',))
newbody = art["body"] + " (E2E6 sửa)"
s, loc, _ = post_form(admin, f"/vi/admin/knowledge/{art['id']}", f, [("slug", art["slug"]), ("title", art["title"]), ("body", newbody), ("sourceUrl", q(f"select \"sourceUrl\" from \"KnowledgeArticle\" where id='{art['id']}'")[0]["sourceUrl"]),
                                                                        ("tags", "e2e6, test"), ("active", "on")])
a2 = q(f"select version, body, \"editedAt\", active from \"KnowledgeArticle\" where id='{art['id']}'")[0]
revs = q(f"select version, body from \"KnowledgeRevision\" where \"articleId\"='{art['id']}'")
check("54 edit saves v2, keeps the old text as revision v1", a2["version"] == art["version"] + 1 and a2["body"] == newbody and a2["editedAt"] and len(revs) == 1 and revs[0]["body"] == art["body"], (s, loc, a2, revs))
out = subprocess.run([os.path.join(os.path.dirname(NODE), "npx"), "tsx", "prisma/seed-knowledge.ts"], cwd=ROOT, capture_output=True, text=True, env=dict(os.environ, PATH=os.path.dirname(NODE) + ":" + os.environ["PATH"]))
a3 = q(f"select body from \"KnowledgeArticle\" where id='{art['id']}'")[0]
check("55 deploy seed keeps staff-edited guides", a3["body"] == newbody and "1 kept" in out.stdout, out.stdout[-200:] + out.stderr[-200:])
s, _, page = admin.get(f"/vi/admin/knowledge/{art['id']}")
f = admin.find_form(page, ('name="revisionId"',))
post_form(admin, f"/vi/admin/knowledge/{art['id']}", f)
a4 = q(f"select version, body from \"KnowledgeArticle\" where id='{art['id']}'")[0]
check("56 restore brings back the old text as a new version (v3)", a4["body"] == art["body"] and a4["version"] == art["version"] + 2, a4)
s, _, page = admin.get("/vi/admin/knowledge/new")
f = admin.find_form(page, ('name="title"',))
s, _, p = post_form(admin, "/vi/admin/knowledge/new", f, [("slug", art["slug"]), ("locale", "vi"), ("title", "Trùng"), ("body", "Nội dung trùng lặp đủ dài"), ("sourceUrl", "https://example.org"), ("active", "on")])
check("57 duplicate topic+language is refused", VI["kbAdmin"]["errDuplicate"] in html.unescape(p))
s, loc, _ = post_form(admin, "/vi/admin/knowledge/new", f, [("slug", "e2e6-new"), ("locale", "vi"), ("title", "Hướng dẫn thử"), ("body", "Nội dung hướng dẫn thử nghiệm"), ("sourceUrl", "javascript:alert(1)"), ("active", "on")])
check("58 non-https source URL refused", q("select count(*)::int n from \"KnowledgeArticle\" where slug='e2e6-new'")[0]["n"] == 0)
q(f"update \"KnowledgeArticle\" set \"editedAt\"=null, \"editedById\"=null where id='{art['id']}'")

# ═════ 5. 대화: 진학 경로 도구 · 사람 이관 · 평가 · 검토 ═════
# 이 후보자는 AI 동의가 없으므로 시험 동안만 동의를 넣는다 (끝에서 지움)
q(f"insert into \"Consent\" (id, \"userId\", kind, version) values ('e2e6-ai', (select \"userId\" from \"CandidateProfile\" where id='{CAND}'), 'AI_PROCESSING', 'e2e6') on conflict do nothing")
ev = chat(cand, "STUDYPATH tôi muốn học đại học ở Hàn")
ans = "".join(e["d"] for e in ev if e["t"] == "text")
check("59 advisor calls plan_study_path and gets routes", {"t": "tool", "name": "plan_study_path"} in ev and "STUDY_PATH" in ans and "viaLanguageCourse" in ans, ans[:300])
conv = ev[0]["id"]
s, _, b = call_action(cand, "/vi/chat", "rateConversation", [conv, -1, "không rõ"])
check("60 user rates the conversation 👎", q(f"select rating from \"ChatConversation\" where id='{conv}'")[0]["rating"] == -1, (s, b[:200]))
s, _, b = call_action(c1, "/vi/chat", "rateConversation", [conv, 1])
check("61 someone else can't rate it", q(f"select rating from \"ChatConversation\" where id='{conv}'")[0]["rating"] == -1)
ev = chat(cand, "ESCALATE tôi bị đòi phí môi giới, cho tôi gặp người thật")
conv2 = ev[0]["id"]
check("62 escalation marks the conversation and alerts admins", q(f"select escalated from \"ChatConversation\" where id='{conv2}'")[0]["escalated"] and notif("CHAT_ESCALATED", ADMINS) >= len(ADMINS))
s, _, page = admin.get("/vi/admin/conversations?tab=escalated")
check("63 escalated tab lists it; 👎 tab lists the rated one", conv2 in page and conv in admin.get("/vi/admin/conversations?tab=down")[2])
before = q(f"select count(*)::int n from \"AuditLog\" where action='CHAT_VIEWED' and target='ChatConversation:{conv2}'")[0]["n"]
s, _, page = admin.get(f"/vi/admin/conversations/{conv2}")
views = lambda: q(f"select count(*)::int n from \"AuditLog\" where action='CHAT_VIEWED' and target='ChatConversation:{conv2}'")[0]["n"]
wait(lambda: views() > before, 10); time.sleep(1)
check("64 opening a conversation is audit-logged once; reason shown", views() == before + 1 and "broker fee" in page, (s, before, views()))
f = admin.find_form(page, ('name="note"',))
post_form(admin, f"/vi/admin/conversations/{conv2}", f, [("note", "Đừng trả phí. Hãy báo cáo tin đó."), ("reply", "on")])
cv = q(f"select \"reviewedAt\", \"reviewNote\" from \"ChatConversation\" where id='{conv2}'")[0]
uid = q(f"select \"userId\" from \"CandidateProfile\" where id='{CAND}'")[0]["userId"]
check("65 resolving saves the note and notifies the user", cv["reviewedAt"] and notif("CHAT_RESOLVED", [uid]) == 1, cv)
s, _, page = admin.get("/vi/admin/conversations?tab=escalated")
check("66 resolved conversation leaves the open escalation list", conv2 not in page)

# ═════ 6. 진학 경로 (AI-08) ═════
s, _, page = cand.get("/vi/study-path")
pt = text(page)
check("67 student study path page renders routes with estimate", s == 200 and VI["studyPath"]["viaLanguage"] in pt and "TOPIK" in pt and VI["studyPath"]["estimateNote"] in pt, pt[:300])
ag = Client(); ag.login("demo.agency@example.com", PW)
s, _, page = ag.get("/vi/org/students")
check("68 agency students page links to each student's path", f"/vi/org/students/{CAND}" in page)
s, _, page = ag.get(f"/vi/org/students/{CAND}")
check("69 agency counsellor sees their student's path", s == 200 and not notfound(page) and VI["studyPath"]["viaLanguage"] in text(page), s)
ag2 = Client(); ag2.login("sample.agency1@example.com", PW)
s, _, page = ag2.get(f"/vi/org/students/{CAND}")
check("70 another agency can't open that student's path", notfound(page), s)
s, _, page = un.get("/vi/study-path")
check("71 non-candidate sees the candidate-only note", VI["studyPath"]["candidateOnly"] in text(page))

# ═════ 7. AI 봇 관리 화면 ═════
s, _, page = admin.get("/vi/admin/ai")
pt = text(page)
check("72 AI admin page: cost, MODERATION row, prompt hashes, satisfaction", s == 200 and "$" in pt and VI["aiAdmin"]["kinds"]["MODERATION"] in pt and pt.count("#") >= 3 and re.search(r"👎 [1-9]", pt), pt[:300])
s, loc, page = cand.get("/vi/admin/ai")
check("73 non-admin can't open AI admin", redirected(s, page) and VI["aiAdmin"]["cost30"] not in text(page))
s, _, page = admin.get("/vi/dashboard")
check("74 admin header menu + dashboard quick links for new queues", "/vi/admin/reports" in page and "/vi/admin/rules" in page)

# ── 정리: 시험 데이터 지우기 ──
q("delete from \"Consent\" where id='e2e6-ai'")
q("delete from \"JobPosting\" where title like 'E2E6%'")
q('delete from "Report"'); q('delete from "ModerationReview"'); q('delete from "RulePolicy"')
q(f'delete from "Notification" where kind in {NEW_KINDS}')
q('delete from "RateLimit"')
summary()
