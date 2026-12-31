"""Makes site/src/data/person.bin, the upper body of the TDK scene, from the free models of MakeHuman (CC0).

python pack_person.py <makehuman/data> <person.bin>: the average young adult of MakeHuman, from the chest up, with the hand closed on
the arm of a pair of glasses. site/src/home/scenes/person.js reads the file.
"""
import json, sys
import numpy as np
from scipy.optimize import minimize
from scipy.spatial.transform import Rotation as R

D, OUT = sys.argv[1].rstrip('/') + '/', sys.argv[2]
V, F, group = [], [], None
for line in open(D + '3dobjs/base.obj'):
    if line[:2] == 'v ': V.append([float(a) for a in line.split()[1:4]])
    elif line[:2] == 'g ': group = line.split()[1]
    elif line[:2] == 'f ': F.append((group, [int(a.split('/')[0]) - 1 for a in line.split()[1:]]))
V = np.array(V)

def target(path):
    move = np.zeros_like(V)
    for line in open(D + 'targets/' + path + '.target'):
        a = line.split()
        if a and a[0][0] != '#': move[int(a[0])] = [float(b) for b in a[1:4]]
    return move

for one in ('caucasian', 'african', 'asian'): V += target(f'macrodetails/{one}-male-young') / 3
V += target('macrodetails/universal-male-young-averagemuscle-averageweight')
rig = json.load(open(D + 'rigs/default.mhskel'))
weights = json.load(open(D + 'rigs/default_weights.mhw'))['weights']
joint = lambda name, end='head': V[rig['joints'][rig['bones'][name][end]]].mean(0)
W = {name: np.zeros(len(V)) for name in weights}
for name, pairs in weights.items():
    for n, w in pairs: W[name][n] = w

# ---- The hand, closed ----
def chain(name):  # the bones from the wrist to this one
    out = []
    while name and name != 'lowerarm02.L':
        out.append(name)
        name = rig['bones'][name]['parent']
    return out[::-1]
hand = [n for n in rig['bones'] if n.endswith('.L') and 'wrist.L' in chain(n)]
wrist, middle, little, index = joint('wrist.L'), joint('finger3-1.L'), joint('finger5-1.L'), joint('finger2-1.L')
unit = lambda v: v / np.linalg.norm(v)
along = unit(middle - wrist)
back = unit(np.cross(index - little, along))  # out of the back of the hand, or of the palm
thumb = joint('finger1-3.L', 'tail')
if np.dot(thumb - middle, back) > 0: back = -back
aside = unit(np.cross(along, back))  # the axis to close the fingers

def pose(x):
    """World matrix of every bone of the hand. x: three angles per finger, then the thumb."""
    turn = {}
    for f in range(4):
        bend = x[3 * f: 3 * f + 3]
        for k in range(3):
            bone = f'finger{f + 2}-{k + 1}.L'
            way = unit(joint(bone, 'tail') - joint(bone))
            axis = unit(np.cross(back, way))
            turn[bone] = R.from_rotvec(axis * bend[k])
            if k == 0: turn[bone] = R.from_rotvec(back * x[21 + f]) * turn[bone]
    for k in range(3):
        turn[f'finger1-{k + 1}.L'] = R.from_rotvec(x[12 + 3 * k: 15 + 3 * k])
    world = {}
    for name in sorted(hand, key=lambda n: len(chain(n))):
        parent = rig['bones'][name]['parent']
        q, t = world.get(parent, (R.identity(), np.zeros(3)))
        at = joint(name)
        mine = turn.get(name, R.identity())
        world[name] = (q * mine, q.apply(at - mine.apply(at)) + t)
    return world

near = lambda n, p: n[np.argsort(((V[n] - p) ** 2).sum(1))]
used = {v for g, f in F if g == 'body' for v in f}
def nail(finger):  # the middle of a nail, the way of the finger and the way out
    bone = f'finger{finger}-3.L'
    skin = np.array([n for n in used if W[bone][n] > 0.9])
    a, b = joint(bone), joint(bone, 'tail')
    way = unit(b - a)
    under = pad(1)[1] if finger == 1 else -unit(np.cross(way, np.cross(back, way)))
    away = V[skin] - (a + 0.66 * (b - a))
    top = skin[np.argmax(-away @ under - 1.5 * np.abs(away @ way) - 1.0 * np.abs(away @ np.cross(way, under)))]
    wide = np.ptp(((V[skin] - a) @ np.cross(way, under))[np.abs(away @ way) < 0.06])
    return {'at': V[top], 'way': way, 'out': -under, 'long': float(np.linalg.norm(b - a)), 'wide': float(wide)}
def pad(finger):  # the skin under the tip of a finger
    bone = f'finger{finger}-3.L'
    skin = np.array([n for n in used if W[bone][n] > 0.9])
    way = unit(joint(bone, 'tail') - joint(bone))
    under = -unit(np.cross(way, np.cross(back, way))) if finger > 1 else None
    if finger == 1:
        toward = joint('finger2-3.L') - joint(bone)
        under = unit(toward - way * np.dot(toward, way))
    at = joint(bone) + 0.62 * (joint(bone, 'tail') - joint(bone))
    score = (V[skin] - at) @ under - 1.2 * np.abs((V[skin] - at) @ way)
    return skin[np.argmax(score)], under
pads = {n: pad(n) for n in (1, 2, 3)}
def moved(world, bone, p):
    q, t = world[bone]
    return q.apply(p) + t
THICK = 0.135
REST = [0.75, 0.4, 0.15, 0.72, 0.5, 0.2, 0.62, 0.6, 0.3, 0.5, 0.6, 0.35]
def wrong(x):
    world = pose(x)
    p = {n: moved(world, f'finger{n}-3.L', V[pads[n][0]]) for n in pads}
    u = {n: world[f'finger{n}-3.L'][0].apply(pads[n][1]) for n in pads}
    between = p[1] - (p[2] * 0.62 + p[3] * 0.38)
    facing = np.dot(u[1], u[2])
    normal = u[2]
    gap = between - normal * THICK  # the thumb is that far below the fingers
    rest = np.concatenate([REST, np.zeros(9), [0.02, 0.0, -0.03, -0.08]])
    side = p[2] - p[3]
    return 400 * gap @ gap + 1.5 * (1 + facing) + 0.8 * ((x - rest) ** 2)[:12].sum() + 0.25 * (x[12:21] ** 2).sum() + 3 * ((x - rest)[21:] ** 2).sum() + 3 * np.dot(side, normal) ** 2 * 10
start = np.concatenate([REST, np.zeros(13)])
chance = np.random.default_rng(1)
tries = [start + np.concatenate([np.zeros(12), chance.normal(0, 0.45, 9), np.zeros(4)]) for _ in range(6)]
CACHE = OUT + '.pose.npy'  # finding the pose of the fingers takes 45 s: only once
import os
from types import SimpleNamespace
if os.path.exists(CACHE): found = SimpleNamespace(x=np.load(CACHE), fun=0)
else:
  found = min((minimize(wrong, one, method='L-BFGS-B', options={'maxiter': 250}) for one in tries), key=lambda one: one.fun)
  np.save(CACHE, found.x)
world = pose(found.x)
print('hand', round(found.fun, 3), found.x.round(2))

def skinned(world, base=1.0):
    out = np.zeros_like(V); total = np.zeros(len(V))
    for name, (q, t) in world.items():
        w = W[name]; n = w > 0
        out[n] += w[n, None] * (q.apply(V[n]) + t); total[n] += w[n]
    return out + (1 - total)[:, None] * V
closed = skinned(world)
easy = np.concatenate([[0.25, 0.3, 0.2, 0.3, 0.35, 0.2, 0.38, 0.38, 0.22, 0.45, 0.4, 0.25], 0.35 * found.x[12:21], np.zeros(4)])
relaxed = skinned(pose(easy))
hold = (closed[pads[1][0]] + 0.62 * closed[pads[2][0]] + 0.38 * closed[pads[3][0]]) / 2

# The other hand is the same in a mirror.
key = {tuple(np.round(p, 3)): n for n, p in enumerate(V)}
sided = np.array([key.get(tuple(np.round(p * [-1, 1, 1], 3)), -1) for p in V])
def mirrored(P):
    out = P.copy()
    for n in np.flatnonzero((V[:, 0] < 0) & (sided >= 0)): out[n] = P[sided[n]] * [-1, 1, 1]
    return out
closed, relaxed = mirrored(closed), mirrored(relaxed)

# ---- What is kept ----
BONES = ['chest', 'neck', 'head', 'upper.L', 'lower.L', 'hand.L', 'upper.R', 'lower.R', 'hand.R']
def owner(name):
    side = name[-2:]
    if name.startswith(('wrist', 'finger', 'metacarpal')): return 'hand' + side
    if name.startswith('lowerarm'): return 'lower' + side
    if name.startswith(('upperarm',)): return 'upper' + side
    if name.startswith('neck'): return 'neck'
    if name.startswith(('spine', 'clavicle', 'shoulder', 'breast', 'pelvis', 'root', 'upperleg', 'lowerleg', 'foot', 'toe')): return 'chest'
    return 'head'
S = np.zeros((len(V), len(BONES)))
for name, w in W.items(): S[:, BONES.index(owner(name))] += w
S /= np.maximum(1e-9, S.sum(1))[:, None]

body = [f for g, f in F if g == 'body']
center = V[body].mean(1)
arm = S[:, [3, 4, 5, 6, 7, 8]].sum(1)
handed = S[:, [5, 8]].sum(1)
faces = np.array([f for f, c in zip(body, center) if c[1] > 3.6 or S[f][:, 3:].sum(1).mean() > 0.5])
ids = np.unique(faces)
index = np.full(len(V), -1); index[ids] = np.arange(len(ids))
quads = index[faces]
P, Phold, Prelax, SK = V[ids], closed[ids], relaxed[ids], S[ids]
shut = 1.3 * target('mouth/mouth-lowerlip-middle-up')[ids] + 0.9 * target('mouth/mouth-lowerlip-ext-up')[ids]  # the lips touch

blink = mirrored_none = (target('expression/units/caucasian/eye-left-closure') + target('expression/units/caucasian/eye-right-closure'))[ids]
smile = target('expression/units/caucasian/mouth-corner-puller')[ids]
brows = (target('expression/units/caucasian/eyebrows-left-up') + target('expression/units/caucasian/eyebrows-right-up'))[ids]
E = {'eye': joint('eye.L')}
# The eyelids, eyelashes and eyeballs of MakeHuman, to place ours.
ball = np.unique([v for g, f in F if g == 'helper-l-eye' for v in f])
lash = {k: [f for g, f in F if g == f'helper-l-eyelashes-{k}'] for k in (1, 2)}
info = {
    'bones': BONES,
    'joints': {'neck': joint('neck01'), 'head': joint('neck03'), 'shoulder': joint('upperarm01.L'), 'elbow': joint('lowerarm01.L'), 'wrist': wrist},
    'eye': V[ball].mean(0), 'eyeSize': (V[ball].max(0) - V[ball].min(0)) / 2,
    'hand': {'along': along, 'back': back, 'aside': aside, 'hold': hold, 'grip': unit(0.62 * closed[pads[2][0]] + 0.38 * closed[pads[3][0]] - closed[pads[1][0]])},
    'count': len(P), 'quads': len(quads),
}
clean = lambda v: {k: clean(x) for k, x in v.items()} if isinstance(v, dict) else [round(float(x), 4) for x in v] if isinstance(v, np.ndarray) else v
print('grip', [round(float(info['hand']['grip'] @ v), 2) for v in (along, back, aside)], 'open', round(float(np.linalg.norm(0.62 * closed[pads[2][0]] + 0.38 * closed[pads[3][0]] - closed[pads[1][0]])), 3))
info = clean(info)
lips = np.zeros(len(V))
for one in ('upperlip', 'lowerlip'):
    much = np.linalg.norm(target(f'mouth/mouth-{one}-volume-incr'), axis=1)
    lips = np.maximum(lips, much / much.max())
lips = lips[ids]

# ---- The file: what it holds, in JSON, then the numbers. Lengths are in decimeters, from the middle of the head. ----
UNIT = 4000
ORIGIN = np.array([0, 7.98, 0.645])
for part, name in ((info['joints'], None),):
    for k in part: part[k] = clean(np.array(part[k]) - ORIGIN)
info['nails'] = [{k: clean(v - ORIGIN if k == 'at' else v) for k, v in nail(f).items()} for f in range(1, 6)]
print(info['nails'])
info['eye'] = clean(np.array(info['eye']) - ORIGIN)
info['hand']['hold'] = clean(np.array(info['hand']['hold']) - ORIGIN)
blocks, info['parts'], size = [], {}, 0
def keep(name, array, kind, wide):
    global size
    raw = array.astype(kind).tobytes()
    raw += b'\0' * (-len(raw) % 4)
    info['parts'][name] = [size, array.size, {'<i2': 'Int16Array', '<u2': 'Uint16Array', 'u1': 'Uint8Array'}[kind], wide]
    blocks.append(raw); size += len(raw)
short = lambda a: np.round(a * UNIT)
def moves(name, delta):  # only the points that move
    n = np.flatnonzero(np.abs(delta).max(1) > 0.5 / UNIT)
    keep(name + 'At', n, '<u2', 1); keep(name, short(delta[n]), '<i2', 3)
keep('points', short(P + shut - ORIGIN), '<i2', 3)
keep('quads', quads, '<u2', 4)
order = np.argsort(-SK, 1)[:, :4]
share = np.take_along_axis(SK, order, 1); share /= share.sum(1)[:, None]
keep('bones', order, 'u1', 4); keep('shares', np.round(share * 255), 'u1', 4)
keep('lips', np.round(lips * 255), 'u1', 1)
moves('easy', Prelax - P); moves('hold', Phold - Prelax); moves('blink', blink); moves('smile', smile); moves('brows', brows)
info['unit'] = UNIT
head = json.dumps(info).encode(); head += b' ' * (-len(head) % 4)
open(OUT, 'wb').write(len(head).to_bytes(4, 'little') + head + b''.join(blocks))
print('file', len(head) + size)
print(json.dumps(info)[:900]); print(len(P), len(quads), 'faces', 'blink', (np.abs(blink).sum(1) > 0).sum(), 'smile', (np.abs(smile).sum(1) > 0).sum())
