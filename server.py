#!/usr/bin/env python3
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlsplit
from pathlib import Path
import http.client
import json
import os

ROOT = Path(__file__).resolve().parent / "public"
API_BASE = os.environ.get("XF_API_BASE", "https://xcreenflix.vercel.app").rstrip("/")
API = urlsplit(API_BASE)
API_PATH = API.path.rstrip("/")
BROWSER_UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def proxy_api(self):
        connection_class = http.client.HTTPSConnection if API.scheme == "https" else http.client.HTTPConnection
        port = API.port or (443 if API.scheme == "https" else 80)
        headers = {
            "User-Agent": BROWSER_UA,
            "Accept": self.headers.get("Accept", "*/*"),
        }
        for name in ("Range", "If-None-Match", "If-Modified-Since"):
            value = self.headers.get(name)
            if value:
                headers[name] = value
        target = API_PATH + self.path
        connection = connection_class(API.hostname, port, timeout=60)
        try:
            connection.request(self.command, target, headers=headers)
            response = connection.getresponse()
            body = response.read()
            self.send_response(response.status)
            for name, value in response.getheaders():
                if name.lower() in ("transfer-encoding", "connection", "content-length", "content-encoding", "keep-alive"):
                    continue
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
        except Exception as exc:
            payload = json.dumps({"error": "proxy_failed", "message": str(exc)}).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(payload)
        finally:
            connection.close()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith("/api/"):
            self.proxy_api()
            return
        if path.startswith("/.vercel") or path.startswith("/__pycache__") or path == "/vercel.json" or path.endswith(".py"):
            self.send_error(404)
            return
        super().do_GET()

    def do_HEAD(self):
        path = urlsplit(self.path).path
        if path.startswith("/api/"):
            self.proxy_api()
            return
        if path.startswith("/.vercel") or path.startswith("/__pycache__") or path == "/vercel.json" or path.endswith(".py"):
            self.send_error(404)
            return
        super().do_HEAD()


def main():
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("", port), Handler)
    print(f"XcreenFlix local: http://localhost:{port}")
    print(f"API: {API_BASE}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
