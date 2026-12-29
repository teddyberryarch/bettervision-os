"""Serve only generated, synthetic demo files to a private LAN interface."""
import argparse
import functools
import http.server
import ipaddress
import socket
from pathlib import Path
from urllib.parse import urlsplit

PRIVATE_NETS = tuple(map(ipaddress.ip_network, ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')))
ROUTES = {'/', '/index.html', '/customer', '/customer/', '/customer/index.html', '/customer/icon.png', '/customer/manifest.webmanifest', '/store', '/store/', '/store/index.html', '/store/icon.png', '/store/manifest.webmanifest'}


def is_private_lan(value):
    try:
        ip = ipaddress.IPv4Address(value)
        return any(ip in network for network in PRIVATE_NETS)
    except ValueError:
        return False


def candidates():
    return sorted({result[4][0] for result in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET) if is_private_lan(result[4][0])})


class DemoHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = dict(http.server.SimpleHTTPRequestHandler.extensions_map, **{'.webmanifest': 'application/manifest+json'})

    def send_head(self):
        if urlsplit(self.path).path not in ROUTES:
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', help='PC private IPv4 from ipconfig')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--dir', type=Path, default=Path(__file__).resolve().parent / 'phone-demo')
    args = parser.parse_args()
    root = args.dir.resolve()
    if not all((root / path).is_file() for path in ('index.html', 'customer/index.html', 'store/index.html')):
        parser.error('Missing exported phone-demo directory')
    addresses = candidates() if not args.host else [args.host]
    if len(addresses) != 1 or not is_private_lan(addresses[0]):
        parser.error(f'Choose the PC private LAN address with --host. Detected: {addresses}')
    host = addresses[0]
    handler = functools.partial(DemoHandler, directory=str(root))
    with http.server.ThreadingHTTPServer((host, args.port), handler) as server:
        print(f'BETTERVISION phone demo: http://{host}:{args.port}/', flush=True)
        print('Keep this window open. Use synthetic data only. Ctrl+C stops the demo.', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
