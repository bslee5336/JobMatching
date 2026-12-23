# JS 없이 서버 액션 폼을 제출하는 테스트용 클라이언트 (점진적 향상 경로)
import html
import os
import http.cookiejar
import re
import time
import urllib.error
import urllib.request
import uuid

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")


def stitch(page):
    """브라우저의 $RS처럼, 나눠 온 조각(S:n)을 자리표시(P:n)에 끼워 넣는다"""
    for m in list(re.finditer(r'<div hidden id="S:(\w+)">(.*?)</div><script>(?:(?!</script>).)*?\$RS\("S:\1","P:\1"\)</script>', page, re.S)):
        slot = f'<template id="P:{m.group(1)}"></template>'
        if slot in page:
            page = page.replace(m.group(0), "", 1).replace(slot, m.group(2), 1)
    return page


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


class Client:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar), NoRedirect)

    def _open(self, req):
        try:
            r = self.opener.open(req, timeout=60)
            return r.status, r.headers.get("location"), stitch(r.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as e:
            return e.code, e.headers.get("location"), e.read().decode("utf-8", "replace")

    def get(self, path):
        return self._open(urllib.request.Request(BASE + path, headers={"Accept-Language": "vi"}))

    @staticmethod
    def forms(page):
        return re.findall(r"<form[^>]*>(.*?)</form>", page, re.S)

    @staticmethod
    def hidden(form):
        out = []
        for tag in re.findall(r"<input[^>]*>", form):
            if 'type="hidden"' not in tag:
                continue
            name = re.search(r'name="([^"]+)"', tag)
            value = re.search(r'value="([^"]*)"', tag)
            if name:
                out.append((html.unescape(name.group(1)), html.unescape(value.group(1)) if value else ""))
        return out

    def find_form(self, page, must=()):
        """must: 폼 안에 반드시 포함되어야 하는 문자열들"""
        for f in self.forms(page):
            if all(m in f for m in must):
                return f
        raise AssertionError(f"form not found: {must}")

    def submit(self, path, must=(), fields=(), drop=()):
        """fields: (name, value) 목록. hidden 필드 중 같은 이름은 덮어쓴다."""
        status, _, page = self.get(path)
        form = self.find_form(page, must)
        if 'name="ticket"' in form:
            time.sleep(3.1)  # 가입은 화면을 연 뒤 3초가 지나야 받는다 (자동 가입 차단)
        override = {k for k, _ in fields}
        pairs = [(k, v) for k, v in self.hidden(form) if k not in override and k not in drop] + list(fields)
        boundary = uuid.uuid4().hex
        body = b""
        for k, v in pairs:
            body += f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
        body += f"--{boundary}--\r\n".encode()
        req = urllib.request.Request(
            BASE + path, data=body, method="POST", headers={"Content-Type": f"multipart/form-data; boundary={boundary}", "Origin": BASE}
        )
        return self._open(req)

    def login(self, email, password, lang="vi"):
        s, loc, _ = self.submit(f"/{lang}/login", must=('name="email"',), fields=[("email", email), ("password", password)])
        assert s == 303 and loc and "dashboard" in loc, (s, loc)
        # 운영 모드 쿠키는 Secure → 테스트용 HTTP(localhost)에서도 보내도록 표시만 바꾼다
        for ck in self.jar:
            ck.secure = False


def text(page):
    page = re.sub(r"<script.*?</script>", " ", page, flags=re.S)
    page = page.replace("<!-- -->", "")
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", page)))


def alerts(page):
    return [html.unescape(re.sub(r"<[^>]+>", "", a)).strip() for a in re.findall(r'role="(?:alert|status)"[^>]*>(.*?)</p>', page, re.S)]
