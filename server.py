"""Serve the ALD browser task and its audio from this computer only."""
import argparse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RUNS = ROOT / "Analysis/polly_audio/runs"
ASSETS = {HERE / name for name in ("index.html", "style.css", "core.js", "ald.js", "vendor/jspsych.js")}
AUDIO = {RUNS / batch / "wav" for batch in ("2026-11-07_cleaned_XH", "2026-12-16_CLP_balanced_5566")}
AUDIO.update(ROOT / "words_by_set_1216" / f"W{i:02}" for i in range(1, 13))
TYPES = {".js": "text/javascript; charset=utf-8", ".html": "text/html; charset=utf-8",
         ".zip": "application/zip", ".json": "application/json",
         ".css": "text/css; charset=utf-8", ".wav": "audio/wav"}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.send_error(403)
            return
        name = unquote(urlsplit(self.path).path)
        if name == "/":
            self.send_response(302)
            self.send_header("Location", f"/{HERE.name}/index.html")
            self.end_headers()
            return
        path = (ROOT / name.lstrip("/")).resolve()
        if not (path in ASSETS or (path.parent == HERE / "lists" and path.suffix == ".js")
                or (path.parent.parent == HERE / "Audio_file" and path.suffix in (".zip", ".json"))
                or (path.parent in AUDIO and path.suffix == ".wav")):
            self.send_error(404)
            return
        try:
            body = path.read_bytes()
        except OSError:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", TYPES[path.suffix])
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        self.wfile.write(body)

    def log_request(self, code="-", size="-"):
        if code not in (200, 302, 404):
            super().log_request(code, size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/{HERE.name}/index.html"
        print(f"ALD Air   {url}\nKeep this window open. Press Ctrl+C to stop.", flush=True)
        if not args.no_open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
