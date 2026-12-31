#!/usr/bin/env python3
"""Download assets of the original Yatra Kathmandu game (new hashed asset format).

The live Kathmandu bundle maps FNV1a(path) -> code.  A code of 22+ chars points to
a/<first14>.y (raw deflate); codes longer than 22 also wrap a custom rkt container.
A 6-char code is a cache version for the plain /path URL.
"""
import re, sys, json, zlib, struct, os, urllib.request, argparse, concurrent.futures

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = 'https://yatrakathmandu.com/'
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
HDRS = {
    'User-Agent': UA, 'Referer': BASE, 'Origin': BASE[:-1],
    'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9', 'Accept-Encoding': 'identity',
    'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin',
}


def fnv1a(path):
    h = 2138848733
    for ch in path:
        h = ((h ^ ord(ch)) * 16777619) & 0xffffffff
    return h


def fetch_bytes(url, attempts=3, timeout=180):
    last = None
    for _ in range(attempts):
        try:
            req = urllib.request.Request(url, headers=HDRS)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
    raise last


def fetch_bundle():
    """Fetch the Kathmandu page and its module bundle. Returns bundle text."""
    html = fetch_bytes(BASE).decode('utf-8', 'replace')
    m = re.search(r'code/[0-9a-f]+\.js', html)
    if not m:
        raise RuntimeError('no bundle in index')
    url = BASE + m.group(0)
    text = fetch_bytes(url).decode('utf-8', 'replace')
    ref = os.path.join(ROOT, 'reference')
    os.makedirs(ref, exist_ok=True)
    open(os.path.join(ref, 'yatra-live.js'), 'w', encoding='utf-8').write(text)
    open(os.path.join(ref, 'yatra-live.url'), 'w').write(url + '\n')
    return text


def load_map(text=None):
    """Map path -> code for every asset referenced by the Kathmandu bundle."""
    if text is None:
        p = os.path.join(ROOT, 'reference', 'yatra-live.js')
        text = open(p, encoding='utf-8', errors='replace').read()
    fmap = {}
    for k, v in re.findall(r'"?(\d{5,10})"?:"([0-9a-zA-Z]{6,30})"', text):
        fmap[int(k)] = v
    return text, fmap


def candidates(text):
    paths = set()
    rx = re.compile(r'[A-Za-z0-9_@+./-]+\.(?:glb|gltf|bin|json|webp|bc7|png|jpg|jpeg|ogg|mp3|wav|m4a|opus|webm|mp4|woff2?|wasm|ktx2|hdr)')
    for m in rx.finditer(text):
        paths.add(m.group(0).lstrip('./'))
    # space-separated preload strings (may contain wildcards and plain names)
    for m in re.finditer(r'"([^"\n]{1,40000})"', text):
        for w in m.group(1).split():
            w = w.strip('(),;')
            if rx.fullmatch(w):
                paths.add(w.lstrip('./'))
    return paths


def resolve(text=None):
    text, fmap = load_map(text)
    res = {}
    for p in candidates(text):
        h = fmap.get(fnv1a(p))
        if h:
            res[p] = h
    return res, fmap, text


# --------------------------------------------------------------------------- rkt container
def _zigzag(v):
    return (v >> 1) ^ -(v & 1)


def rkt_decode(data):
    """Port of the site's rkt(a) decoder (column/delta/predictor container)."""
    n0, o = struct.unpack_from('<II', data, 0)
    if o == 0:
        return data[8:]
    r = struct.unpack_from('<%dI' % (o * 3), data, 8)
    off = 8 + o * 12
    out = bytearray(n0)
    l = 0
    for f in range(o):
        d = r[f]
        u = r[o + f]
        p = r[2 * o + f]
        b = u & 15
        g = (u >> 4) & 65535
        m = (u >> 20) & 15
        x = u >> 24
        pay_len = p if m == 5 else d
        T = data[off:off + pay_len]
        off += pay_len
        if m == 0 and x == 0:
            out[l:l + d] = T[:d]
            l += d
            continue
        if m == 5:
            # delta-coded vertex cache stream; b is 2 or 4
            S = d // b
            fmt = '<H' if b == 2 else '<I'
            mask = 0xffff if b == 2 else 0xffffffff
            R = [0] * 16
            I = [0] * 16
            P = [0] * 16
            C = 4
            D = 4 + struct.unpack_from('<I', T, 0)[0]
            L = 0
            B = 0
            N = 0
            O = 0

            def F(Hh):
                nonlocal B, N, O, D
                if Hh == 0:
                    P[B & 15] = N
                    B += 1
                    v = N
                    N += 1
                    return v
                if Hh < 14:
                    return P[(B - Hh) & 15]
                W = 0
                X = 0
                while True:
                    G = T[D]
                    D += 1
                    W |= (G & 127) << X
                    X += 7
                    if not (G & 128):
                        break
                O += _zigzag(W)
                P[B & 15] = O
                B += 1
                return O

            for H in range(0, S, 3):
                W = T[C]
                C += 1
                X = W >> 4
                if X < 15:
                    G = R[(L - 1 - X) & 15]
                    U = I[(L - 1 - X) & 15]
                    j = F(W & 15)
                else:
                    G = F(W & 15)
                    J = T[C]
                    C += 1
                    U = F(J >> 4)
                    j = F(J & 15)
                R[L & 15] = G
                I[L & 15] = j
                L += 1
                R[L & 15] = j
                I[L & 15] = U
                L += 1
                if X == 15:
                    R[L & 15] = U
                    I[L & 15] = G
                    L += 1
                for k, val in ((H, G), (H + 1, U), (H + 2, j)):
                    if k < S:
                        struct.pack_into(fmt, out, l + k * b, val & mask)
            l += d
            continue
        if b == 4:
            S = d >> 2
            Rscale = 2.0 ** (-p)
            # The payload stores four byte planes: low byte of all values, then
            # the next byte of all values, and so on.
            z = [0.0] * S
            pos = 0
            for Pp in range(min(g, S)):
                Cc = 0
                for D in range(Pp, S, g):
                    Lv = T[pos] | (T[S + pos] << 8) | (T[2 * S + pos] << 16) | (T[3 * S + pos] << 24)
                    pos += 1
                    Cc += _zigzag(Lv)
                    Cc &= 0xffffffff
                    if Cc >= 0x80000000:
                        Cc -= 0x100000000
                    z[D] = Cc * Rscale
            out[l:l + d] = struct.pack('<%df' % S, *z)
            l += d
            continue
        # general integer block (b is 1 or 2)
        v = d // b
        y = T
        mask = 0xff if b == 1 else 0xffff
        k = [0] * v
        M = None
        if m == 3:
            M = list(struct.unpack_from('<%d%s' % (v, 'B' if b == 1 else 'H'), out, l - p))
        A = g if x == 2 else 1
        _ = A
        E = 0
        if b == 2 and x == 2 and m in (1, 3):
            for Tt in range(min(g, v)):
                S = y[E] | (y[v + E] << 8)
                E += 1
                z = _zigzag(S) + (M[Tt] if m == 3 else 0)
                k[Tt] = z & mask
                if m == 1:
                    for Rr in range(Tt + g, v, g):
                        S = y[E] | (y[v + E] << 8)
                        E += 1
                        pz = _zigzag(S)
                        z = z + pz
                        k[Rr] = z & mask
                else:
                    Rv = z - M[Tt]
                    for Ii in range(Tt + g, v, g):
                        S = y[E] | (y[v + E] << 8)
                        E += 1
                        Rv = (Rv + _zigzag(S)) & 0xffffffff
                        if Rv >= 0x80000000:
                            Rv -= 0x100000000
                        k[Ii] = (Rv + M[Ii]) & mask
        else:
            w = 0
            for Tt in range(A):
                for S in range(Tt, v, _):
                    if b == 1:
                        z = y[E]
                    elif x:
                        z = y[E] | (y[v + E] << 8)
                    else:
                        z = y[2 * E] | (y[2 * E + 1] << 8)
                    E += 1
                    if m == 4:
                        z = w - z
                        k[S] = z & mask
                        if k[S] >= w:
                            w = k[S] + 1
                        continue
                    if m:
                        z = _zigzag(z)
                    if m == 0:
                        val = z
                    elif m == 3:
                        val = z + M[S] + (0 if S < g else k[S - g] - M[S - g])
                    elif S < g:
                        val = z
                    elif m == 2 and S >= 2 * g:
                        val = z + 2 * k[S - g] - k[S - 2 * g]
                    else:
                        val = z + k[S - g]
                    k[S] = val & mask
        struct.pack_into('<%d%s' % (v, 'B' if b == 1 else 'H'), out, l, *k) if v else None
        for Tt in range(v * b, d):
            out[l + Tt] = y[Tt]
        l += d
    if l != len(out):
        raise ValueError('rkt incomplete %d/%d' % (l, len(out)))
    return bytes(out)


def decode_code(code):
    """Return (kind, payload bytes or URL) for one asset code."""
    if len(code) < 22:
        return ('plain', code)
    raw = fetch_bytes(BASE + 'a/' + code[:14] + '.y')
    data = zlib.decompress(raw, -15)
    if len(code) > 22:
        data = rkt_decode(data)
    return ('hashed', data)


def fetch_path(path, code):
    if len(code) < 22:
        url = BASE + path + '?v=' + code
        return fetch_bytes(url)
    kind, data = decode_code(code)
    return data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--list', action='store_true')
    ap.add_argument('--refresh', action='store_true')
    ap.add_argument('--download', action='store_true')
    ap.add_argument('--all', action='store_true', help='download every resolved Kathmandu asset')
    ap.add_argument('--out', default=os.path.join(ROOT, 'tools', 'orig_dl'))
    ap.add_argument('--match', default='')
    ap.add_argument('--jobs', type=int, default=6)
    ap.add_argument('--path', nargs='*', default=[])
    ap.add_argument('--force', action='store_true')
    a = ap.parse_args()
    if a.refresh:
        fetch_bundle()
    res, fmap, text = resolve()
    print(f'map entries: {len(fmap)}, resolved paths: {len(res)}')
    if a.list:
        for p in sorted(res):
            print(res[p], p)
    if a.download:
        if a.path:
            paths = a.path
        elif a.all or not a.match:
            paths = sorted(res)
        else:
            paths = [p for p in sorted(res) if re.search(a.match, p)]
        print('downloading', len(paths), 'assets to', a.out)

        def one(p):
            code = res.get(p) or fmap.get(fnv1a(p))
            if not code:
                return (p, None, 'no code')
            dst = os.path.join(a.out, p)
            if not a.force and os.path.exists(dst) and os.path.getsize(dst) > 0:
                return (p, os.path.getsize(dst), 'have')
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            try:
                data = fetch_path(p, code)
                with open(dst, 'wb') as f:
                    f.write(data)
                return (p, len(data), 'ok')
            except Exception as e:
                return (p, None, f'ERR {e}')
        with concurrent.futures.ThreadPoolExecutor(max_workers=a.jobs) as ex:
            for p, n, st in ex.map(one, paths):
                print(f'{st:4s} {n if n is not None else "-":>10} {p}', flush=True)


if __name__ == '__main__':
    main()
