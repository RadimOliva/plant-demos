"""Static server for the Plant Lab that forbids caching, so a plain reload always gets the current code.

    python serve.py [port]          only this computer can open it
    python serve.py [port] --lan    also reachable from other devices on the same network (for phone tests)
"""
import functools
import http.server
import os
import socket
import sys


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def lan_address():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.0.2.1", 9))  # no packet is sent; this only picks the outgoing interface
        return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    lan = "--lan" in sys.argv
    port = int(args[0]) if args else 8741
    here = os.path.dirname(os.path.abspath(__file__))
    handler = functools.partial(NoCacheHandler, directory=here)
    with http.server.ThreadingHTTPServer(("0.0.0.0" if lan else "127.0.0.1", port), handler) as srv:
        print(f"Plant Lab on http://localhost:{port}")
        if lan:
            print(f"On your network: http://{lan_address()}:{port}  (serves this folder to every device on the network)")
        srv.serve_forever()
