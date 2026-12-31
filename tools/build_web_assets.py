#!/usr/bin/env python3
"""Build public/orig: real world data + chosen original models."""
import os, json, gzip, shutil, math, collections, struct
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'tools', 'orig_dl')
OUT = os.path.join(ROOT, 'public', 'orig')
os.makedirs(os.path.join(OUT, 'data'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'models'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'world'), exist_ok=True)

C = json.loads(gzip.decompress(open(os.path.join(SRC, 'world/city.bin'), 'rb').read()))
L = json.load(open(os.path.join(SRC, 'models/landmarks.json')))
P39 = json.load(open(os.path.join(ROOT, 'reference/places.json')))
bym = collections.defaultdict(list)
for x in C['landmarks']: bym[x['m']].append(x)

# projection fit lat/lon -> world x/z (pure affine, max error 0.06 m)
pairs = [(v['lat'], v['lon'], bym[k][0]['x'], bym[k][0]['z']) for k, v in L.items() if v.get('lat') is not None and k in bym]
n = len(pairs); slat = sum(p[0] for p in pairs); slon = sum(p[1] for p in pairs); sx = sum(p[2] for p in pairs); sz = sum(p[3] for p in pairs)
A = (n * sum(p[1]*p[2] for p in pairs) - slon*sx) / (n * sum(p[1]*p[1] for p in pairs) - slon*slon); c1 = (sx - A*slon) / n
B = -(n * sum(p[0]*p[3] for p in pairs) - slat*sz) / (n * sum(p[0]*p[0] for p in pairs) - slat*slat); c2 = (sz + B*slat) / n
def proj(lat, lon): return (A*lon + c1, -B*lat + c2)
proj_info = {'A': A, 'c1': c1, 'B': B, 'c2': c2}

# places (39): centre = site in the world
FALLBACK = {'ashokbinayak': (-105, 10), 'newroad': (600, 109), 'ranipokhari': (820, -400), 'narayanhiti': (1065, -1000), 'singhadurbar': (1465, 645), 'patandhoka': (1140, 2530)}
places = []
for p in P39:
    m = p.get('m'); cx = cz = None; src = ''
    if m and m not in bym and m.replace('dokha', 'dhoka') in bym: m = m.replace('dokha', 'dhoka')
    if m and m in bym:
        cx, cz = bym[m][0]['x'], bym[m][0]['z']; src = 'lm'
    elif p.get('at'):
        cx, cz = p['at']; src = 'at'
    elif m and m in L and L[m].get('lat') is not None:
        cx, cz = proj(L[m]['lat'], L[m]['lon']); src = 'geo'
    if cx is None and p['id'] in FALLBACK:
        cx, cz = FALLBACK[p['id']]; src = 'clone'
    st = p.get('stand') or []
    sx_, sz_ = cx + (st[0] if len(st) > 0 else 0), cz + (st[1] if len(st) > 1 else 0)
    heading = st[2] if len(st) > 2 else None
    places.append({'id': p['id'], 'k': p['k'], 'm': m, 'x': round(cx, 1), 'z': round(cz, 1), 'sx': round(sx_, 1), 'sz': round(sz_, 1),
                   'hd': heading, 'r': p.get('r'), 'big': 1 if p.get('big') else 0, 'en': p['en'], 'np': p['np'], 't': p['t'], 'src': src})
missing = [p['id'] for p in places if p['x'] is None]

# world-space colliders for the placed landmarks, from each model's authored collision shapes
defs = {}
for fn in ('landmarks.json', 'temples.json', 'places_marks.json'):
    fp = os.path.join(SRC, 'models', fn)
    if os.path.exists(fp): defs.update(json.load(open(fp)))
lcol = []
for l in C['landmarks']:
    d = defs.get(l['m'])
    if not d: continue
    hd = l.get('hd', 0) or 0; cs = math.cos(hd * math.pi / 180); sn = math.sin(hd * math.pi / 180)
    for sh in d.get('collision', []) or []:
        c = sh.get('center') or [0, 0, 0]
        wx = l['x'] + c[0] * cs - c[2] * sn
        wz = l['z'] + c[0] * sn + c[2] * cs
        if sh.get('shape') == 'circle':
            r = sh.get('radius') or 0
            if r > 0.15: lcol.append([round(wx, 2), round(wz, 2), round(r, 2), 0])
        else:
            hw, hz = sh['half'][0], sh['half'][2]
            if hw > 0.08 and hz > 0.08: lcol.append([round(wx, 2), round(wz, 2), round(hw, 2), round(hz, 2), round(-(hd * math.pi / 180) + (sh.get('yaw') or 0), 4)])

# world data: keep original compact delta encoding, decode in JS like the original CW()
world = {
    'A': A, 'c1': c1, 'B': B, 'c2': c2, 'colliders': lcol,
    'bounds': C['bounds'], 'base': C['base'], 'hgrid': C['hgrid'], 'steps': C['steps'],
    'names': C['names'], 'roads': C['roads'], 'water': C['water'], 'green': C['green'],
    'places': C['places'], 'landmarks': C['landmarks'],
}
json.dump(world, open(os.path.join(OUT, 'data/world.json'), 'w'), separators=(',', ':'))
json.dump(places, open(os.path.join(OUT, 'data/places39.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
info = {k: {kk: v[kk] for kk in ('lat', 'lon', 'heading', 'size') if kk in v} for k, v in L.items()}
json.dump(info, open(os.path.join(OUT, 'data/landmarks-info.json'), 'w'), separators=(',', ':'))
shutil.copyfile(os.path.join(SRC, 'world/height16.bin'), os.path.join(OUT, 'world/height16.bin'))
print('world.json', os.path.getsize(os.path.join(OUT, 'data/world.json')), 'places39', len(places), 'missing centres:', missing, 'landmark colliders', len(lcol))
print('proj', proj_info)
print('places:', [(p['id'], p['x'], p['z'], p['src']) for p in places])

# models to ship
MODELS = """bike rider bike_far riders people_anims npc_anims trees plants
boudha swayambhu swayambhu_shikhara vajra dharahara ghantaghar maju_dega kasthamandap kumari_ghar taleju_ktm basantapur
trailokya_mohan akash_bhairav ashok_binayak patan_dokha chabahil_stupa ashok_stupa narayanhiti narayanhiti_gate
singha_durbar shahid_gate pokhari_rail gaddi_baithak krishna_oct ktm_wing gaddi_wing pagoda_l pagoda_m pagoda_s gompa
chaitya_a chaitya_b hanuman hanuman_gate sattal shikhara_white juddha kageshwor kb_shrine singha_gate bell_large redwall
king_column arcade km_court bud_terrace bud_statues kumari_ghar shrinesmall shrine_small krishna_mandir shiva_parvati annapurna_asan bhimsen_patan hari_shankar taleju_patan pashupatinath vishwanath_patan pati patan_palace jagannath patan_dhoka""".split()
copied = []; nofile = []
for m in dict.fromkeys(MODELS):
    s = os.path.join(SRC, 'models', m + '.glb'); d = os.path.join(OUT, 'models', m + '.glb')
    if os.path.exists(s): shutil.copyfile(s, d); copied.append(m)
    else: nofile.append(m)
print('copied models', len(copied), 'missing', nofile)
