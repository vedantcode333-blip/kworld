#!/usr/bin/env python3
"""Download plain-path files of the original Yatra site (world/, tex/, snd/...)."""
import sys, os, re, zlib, gzip, urllib.request, argparse, concurrent.futures
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import orig_assets as oa

def fetch(path):
    url = oa.BASE + path
    req = urllib.request.Request(url, headers=oa.HDRS)
    with urllib.request.urlopen(req, timeout=240) as r:
        raw = r.read()
    enc = r.headers.get('Content-Encoding', '')
    if enc == 'gzip': raw = gzip.decompress(raw)
    elif enc == 'deflate':
        try: raw = zlib.decompress(raw)
        except Exception: raw = zlib.decompress(raw, -15)
    ctype = r.headers.get('Content-Type', '')
    if 'text/html' not in ctype and not path.endswith(('.js', '.css', '.woff2')):
        for wbits in (-15, 15, 47):
            try: return zlib.decompress(raw, wbits)
            except Exception: pass
    return raw

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(oa.ROOT, 'tools', 'orig_dl'))
    ap.add_argument('--jobs', type=int, default=6)
    ap.add_argument('paths', nargs='+')
    a = ap.parse_args()
    def one(p):
        dst = os.path.join(a.out, p)
        if os.path.exists(dst) and os.path.getsize(dst) > 0:
            return (p, os.path.getsize(dst), 'have')
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        try:
            d = fetch(p)
            open(dst, 'wb').write(d)
            return (p, len(d), 'ok')
        except Exception as e:
            return (p, None, f'ERR {e}')
    with concurrent.futures.ThreadPoolExecutor(max_workers=a.jobs) as ex:
        for p, n, st in ex.map(one, a.paths):
            print(f'{st:4s} {n if n is not None else "-":>10} {p}', flush=True)
