import re
# 로컬 테스트용 Claude Messages API 흉내 (실제 모델 아님). 요청 모양과 우리 코드의 처리 경로만 확인한다.
import json, re, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOG = []

def sse(handler, events):
    handler.send_response(200)
    handler.send_header("Content-Type", "text/event-stream")
    handler.end_headers()
    for e in events:
        handler.wfile.write(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n".encode())
        handler.wfile.flush()

def message_events(blocks, stop):
    ev = [{"type": "message_start", "message": {"id": "msg_mock", "type": "message", "role": "assistant", "model": "claude-opus-5-5", "content": [], "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 100, "output_tokens": 1}}}]
    for i, b in enumerate(blocks):
        if b["type"] == "text":
            ev.append({"type": "content_block_start", "index": i, "content_block": {"type": "text", "text": ""}})
            for chunk in re.findall(r".{1,12}", b["text"], re.S):
                ev.append({"type": "content_block_delta", "index": i, "delta": {"type": "text_delta", "text": chunk}})
        else:
            ev.append({"type": "content_block_start", "index": i, "content_block": {"type": "tool_use", "id": b["id"], "name": b["name"], "input": {}}})
            ev.append({"type": "content_block_delta", "index": i, "delta": {"type": "input_json_delta", "partial_json": json.dumps(b["input"])}})
        ev.append({"type": "content_block_stop", "index": i})
    ev.append({"type": "message_delta", "delta": {"stop_reason": stop, "stop_sequence": None}, "usage": {"output_tokens": 50}})
    ev.append({"type": "message_stop"})
    return ev

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):  # 연결 확인 (모델 정보 조회)
        ok = self.path.startswith("/v1/models/")
        body = json.dumps({"type": "model", "id": self.path.rsplit("/", 1)[-1], "display_name": "mock", "created_at": "2026-01-01T00:00:00Z"} if ok else {}).encode()
        self.send_response(200 if ok else 404)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        LOG.append({"path": self.path, "beta": self.headers.get("anthropic-beta"), "model": body.get("model"), "fallbacks": body.get("fallbacks"), "effort": (body.get("output_config") or {}).get("effort"), "stream": body.get("stream", False), "tools": [t["name"] for t in body.get("tools", [])]})
        with open(sys.argv[2], "w") as f:
            json.dump(LOG, f)
        if body.get("stream"):
            return self.chat(body)
        user = body["messages"][-1]["content"]
        user = user if isinstance(user, str) else " ".join(b.get("text", "") for b in user)
        if "<listing type=" in user:
            flags = []
            if "100% visa" in user.lower():
                flags.append({"kind": "UNREALISTIC", "risk": "HIGH", "quote": "100% visa", "ko": "비자 보장 문구", "vi": "Cam kết visa", "en": "Guaranteed visa claim"})
            if "maybe-false" in user:
                flags.append({"kind": "FALSE_INFO", "risk": "LOW", "quote": "maybe-false", "ko": "허위 의심", "vi": "Nghi sai", "en": "Possibly false"})
            text = json.dumps({"flags": flags})
        elif "<listing_type>JOB" in user:
            text = json.dumps({"title": "Công nhân sản xuất linh kiện ô tô", "sourceLang": "vi", "category": "MANUFACTURING", "workCountry": "KR", "visaTypes": ["E-7-4"],
              "minTopik": 2, "minExperienceMonths": 12, "minEdu": None, "salaryMin": 2800000, "salaryMax": None, "currency": "KRW", "housing": True, "region": "Hwaseong",
              "description": {"ko": "화성 자동차 부품 생산직입니다. 기숙사 제공.", "vi": "Sản xuất linh kiện ô tô tại Hwaseong. Có ký túc xá.", "en": "Auto-parts production in Hwaseong. Dormitory provided."},
              "warnings": [{"kind": "DISCRIMINATION", "ko": "나이 제한은 뺐습니다", "vi": "Đã bỏ giới hạn tuổi", "en": "Age limit removed"}]})
        elif "<transcript>" in user:
            n = int(re.search(r"(\d+) lines", user).group(1))
            text = json.dumps({"translations": {l: [f"[{l}] line {i+1}" for i in range(n)] for l in ("ko", "vi", "en")},
                               "summary": {"ko": "CNC 경력 3년을 소개합니다.", "vi": "Giới thiệu 3 năm kinh nghiệm CNC.", "en": "Introduces 3 years of CNC experience."}})
        elif "translat" in json.dumps(body.get("system", "")).lower():
            schema = json.dumps((body.get("output_config") or {}).get("format", {}))
            text = json.dumps({"ko": "[ko] 번역", "vi": "[vi] bản dịch", "en": "[en] translation"}) if '"ko"' in schema else json.dumps({"translation": "[tr] " + user[-60:]})
        elif "<data>" in user:
            data = json.loads(user.split("<data>")[1].split("</data>")[0])
            rankings = []
            for n, it in enumerate(data["items"]):
                rankings.append({
                    "id": it["id"], "score": max(0, 90 - n * 7),
                    "reasons": [
                        {"field": "pref.goals", "ko": "목표와 맞는 기회", "vi": "Phù hợp với mục tiêu", "en": "Fits your goals"},
                        {"field": "language.topik", "ko": "TOPIK 9급 보유", "vi": "TOPIK cấp 9", "en": "TOPIK level 9"},  # 입력에 없는 숫자 → Guard가 제거
                    ],
                    "gapActions": [{"ruleId": i["code"], "ko": "다음 시험 준비", "vi": "Chuẩn bị kỳ thi tới", "en": "Prepare for the next exam"} for i in it["issues"][:1]],
                })
            text = json.dumps({"rankings": rankings})
        else:
            text = json.dumps({"jobCategories": ["MANUFACTURING"], "skills": ["CNC"], "experienceMonths": 30, "highestEdu": None, "goals": ["JOB_KR"], "studyLevels": [], "majors": [], "evidence": [{"field": "skills", "quote": "Thợ CNC"}]})
        out = {"id": "msg_mock", "type": "message", "role": "assistant", "model": "claude-opus-5-5", "content": [{"type": "text", "text": text}], "stop_reason": "end_turn", "stop_sequence": None, "usage": {"input_tokens": 500, "output_tokens": 300}}
        b = json.dumps(out).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def chat(self, body):
        last = body["messages"][-1]["content"]
        results = [b for b in last if isinstance(b, dict) and b.get("type") == "tool_result"]
        tools = [t["name"] for t in body.get("tools", [])]
        if "applicant_summary" in tools:
            if results:
                sse(self, message_events([{"type": "text", "text": "ORG_SUMMARY " + results[0]["content"][:300]}], "end_turn"))
            else:
                sse(self, message_events([{"type": "tool_use", "id": "toolu_o1", "name": "applicant_summary", "input": {"period": "ALL"}}], "tool_use"))
            return
        if "list_my_students" in tools:
            if results:
                sse(self, message_events([{"type": "text", "text": "AGENCY_STUDENTS " + results[0]["content"][:400]}], "end_turn"))
            else:
                sse(self, message_events([{"type": "tool_use", "id": "toolu_a1", "name": "list_my_students", "input": {}}], "tool_use"))
            return
        msgs = body["messages"]
        first_user = msgs[-1]["content"] if isinstance(msgs[-1]["content"], str) else " ".join(b.get("text", "") for b in msgs[-1]["content"] if isinstance(b, dict))
        prev_user = next((m["content"] for m in reversed(msgs) if m["role"] == "user" and isinstance(m["content"], str)), "")
        if not prev_user:
            prev_user = " ".join(b.get("text", "") for m in msgs if m["role"] == "user" and isinstance(m["content"], list) for b in m["content"] if isinstance(b, dict) and b.get("type") == "text")
        if results and results[0].get("tool_use_id") == "toolu_sp1":
            sse(self, message_events([{"type": "text", "text": "STUDY_PATH " + results[0]["content"][:600]}], "end_turn"))
            return
        if results and results[0].get("tool_use_id") == "toolu_esc1":
            sse(self, message_events([{"type": "text", "text": "Mình đã chuyển cho nhân viên."}], "end_turn"))
            return
        if not results and "STUDYPATH" in first_user and "plan_study_path" in tools:
            sse(self, message_events([{"type": "tool_use", "id": "toolu_sp1", "name": "plan_study_path", "input": {}}], "tool_use"))
            return
        if not results and "ESCALATE" in first_user:
            sse(self, message_events([{"type": "tool_use", "id": "toolu_esc1", "name": "escalate_to_human", "input": {"reason": "user asked for a person about broker fee"}}], "tool_use"))
            return
        if results:
            data = json.loads(results[0]["content"])
            src = (data.get("results") or [{}])[0].get("sourceUrl", "none")
            sse(self, message_events([{"type": "text", "text": f"Theo hướng dẫn chính thức, bạn cần thư mời nhập học và chứng minh tài chính. Nguồn: {src}"}], "end_turn"))
        else:
            sse(self, message_events([{"type": "text", "text": "Để mình kiểm tra hướng dẫn."}, {"type": "tool_use", "id": "toolu_mock1", "name": "search_knowledge", "input": {"query": "D-4 visa giấy tờ"}}], "tool_use"))

ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
