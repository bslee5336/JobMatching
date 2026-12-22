# 테스트용 SMTP 수신기: 받은 메일을 mails/ 에 파일로 저장한다
import asyncio, os, sys, time
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

async def handle(r, w):
    def send(s): w.write((s + "\r\n").encode())
    send("220 sink"); await w.drain()
    data = None
    while True:
        line = await r.readline()
        if not line: break
        cmd = line.decode(errors="replace").strip()
        u = cmd.upper()
        if u.startswith("EHLO"): send("250-sink"); send("250 8BITMIME")
        elif u.startswith("HELO"): send("250 sink")
        elif u.startswith("MAIL") or u.startswith("RCPT") or u.startswith("RSET") or u.startswith("NOOP"): send("250 ok")
        elif u == "DATA":
            send("354 go"); await w.drain()
            buf = []
            while True:
                l = await r.readline()
                if l in (b".\r\n", b".\n", b""): break
                buf.append(l)
            open(os.path.join(OUT, f"{time.time_ns()}.eml"), "wb").write(b"".join(buf))
            send("250 queued")
        elif u == "QUIT": send("221 bye"); await w.drain(); break
        else: send("250 ok")
        await w.drain()
    w.close()

async def main():
    srv = await asyncio.start_server(handle, "127.0.0.1", 2526)
    async with srv: await srv.serve_forever()
asyncio.run(main())
