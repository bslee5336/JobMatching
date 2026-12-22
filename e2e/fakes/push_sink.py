# 가짜 웹 푸시 서비스 (HTTPS). /ok/* → 201, /gone/* → 410. 요청을 pushes.json에 기록
import json, ssl, sys, os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
LOG = []
OUT = os.path.join(sys.argv[1], "pushes.json")
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        n = int(self.headers.get("content-length", 0)); body = self.rfile.read(n)
        LOG.append({"path": self.path, "len": len(body), "enc": self.headers.get("content-encoding"), "auth": (self.headers.get("authorization") or "")[:6], "ttl": self.headers.get("ttl")})
        json.dump(LOG, open(OUT, "w"))
        self.send_response(410 if self.path.startswith("/gone") else 201); self.send_header("Content-Length", "0"); self.end_headers()
srv = ThreadingHTTPServer(("127.0.0.1", 4600), H)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(f"{sys.argv[1]}/cert.pem", f"{sys.argv[1]}/key.pem")
srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
srv.serve_forever()
