"""Static server for Loop Demo 4. Serves the whole project folder (later steps import ../Lab/organs.js and ../Flora)
with caching off, and sends "/" to the demo. Only this computer can open it.

    python LoopDemo4/serve.py [port]
"""
import functools
import http.server
import os
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path in ("", "/"):
            self.send_response(302)
            self.send_header("Location", "/LoopDemo4/")
            self.end_headers()
            return
        super().do_GET()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8745
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=root)) as srv:
        print(f"Loop Demo 4 on http://localhost:{port}")
        srv.serve_forever()
