"""Static server for Loop Demo 3. Serves the whole project folder (the demo imports ../Lab/organs.js)
with caching off, and sends "/" to the demo. Only this computer can open it.

    python LoopDemo3/serve.py [port]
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
            self.send_header("Location", "/LoopDemo3/")
            self.end_headers()
            return
        super().do_GET()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8744
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=root)) as srv:
        print(f"Loop Demo 3 on http://localhost:{port}")
        srv.serve_forever()
