"""Makes site/src/data/glove.bin, the gloved hand of Bullseye, closed on a bar, from the free hand of MakeHuman (CC0).

python glove.py <makehuman/data> <glove.bin>
The file: the numbers of points and of corners of triangles in Uint32, the points in Int16 (0.01 mm), the corners in Uint16, then
for each point how much it is on a pad of the glove (0 to 255) in Uint8. The bar runs along z, its middle is the origin, the index is toward -z. Meters.
"""
import sys
TO = sys.argv[2]
sys.argv[2] = TO + '.person'
exec(open(__file__.replace('glove.py', 'pack_person.py')).read().split('# ---- What is kept')[0])
RADIUS, SKIN = 0.27, 0.035  # of the bar and of the leather, in decimeters
fingers = (2, 3, 4, 5)
to_index = unit(index - little)
bar = unit(to_index * 0.95 + along * 0.3)
palm = (joint('finger2-1.L') + joint('finger5-1.L')) / 2 * 0.62 + wrist * 0.38
middle_of_bar = palm - back * (RADIUS + SKIN + 0.17) + along * 0.18
tips = {}
for f in (1, *fingers):
    for k in (2, 3):
        bone = f'finger{f}-{k}.L'
        skin = np.array([n for n in used if W[bone][n] > 0.85])
        tips[bone] = skin
def far(p):  # from the skin of the bar
    d = p - middle_of_bar
    return np.linalg.norm(d - np.outer(d @ bar, bar), axis=1) - RADIUS - SKIN
def wrong(x):
    world = pose(x)
    cost = 0
    for bone, skin in tips.items():
        q, t = world[bone]
        near = np.sort(far(q.apply(V[skin]) + t))[:6].mean()  # the skin that touches
        cost += 40 * near ** 2
    q, t = world['finger1-3.L']
    d = q.apply(joint('finger1-3.L', 'tail')) + t - middle_of_bar
    cost += 1.2 * (d @ bar - 0.55) ** 2 + 8 * max(0, d @ back + 0.15) ** 2  # the thumb lies forward, along the bar
    for f in fingers:  # the fingers come over it
        q, t = world[f'finger{f}-3.L']
        d = q.apply(joint(f'finger{f}-3.L', 'tail')) + t - middle_of_bar
        cost += 12 * max(0, d @ back + 0.12) ** 2
    bend = x[:12].reshape(4, 3)
    return cost + 0.7 * ((bend - [1.0, 1.0, 0.55]) ** 2).sum() + 0.15 * (x[12:21] ** 2).sum() + 4 * (x[21:] ** 2).sum()
import os
CACHE = TO + '.pose.npy'
if os.path.exists(CACHE): x = np.load(CACHE)
else:
    x = min((minimize(wrong, np.concatenate([np.tile([1.0, 1.0, 0.55], 4), chance.normal(0, 0.3, 9), np.zeros(4)]), method='L-BFGS-B', options={'maxiter': 120}) for _ in range(2)), key=lambda one: one.fun).x
    np.save(CACHE, x)
print(round(wrong(x), 3), x.round(2))
P = skinned(pose(x))

# ---- The hand and a little of the arm, twice smoother ----
arm = sum(w for name, w in W.items() if name.endswith('.L') and name.startswith(('wrist', 'finger', 'metacarpal', 'lowerarm')))
quads = np.array([f for g, f in F if g == 'body' and arm[f].min() > 0.95 and (V[f].mean(0) - wrist) @ along > -0.42])
ids = np.unique(quads)
index_of = np.full(len(V), -1); index_of[ids] = np.arange(len(ids)); quads = index_of[quads]
P = P[ids]
def normals(P, tri):
    n = np.zeros_like(P); c = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
    for i in range(3): np.add.at(n, tri[:, i], c)
    return n / np.linalg.norm(n, axis=1)[:, None]
split = lambda q: np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
rest = normals(V[ids], split(quads))
pad = np.zeros(len(ids))
smooth = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1)
hump = lambda s: smooth(s, 0.12, 0.3) * (1 - smooth(s, 0.7, 0.88))
for f in fingers:
    for k in (1, 2):
        a, b = joint(f'finger{f}-{k}.L'), joint(f'finger{f}-{k}.L', 'tail')
        w = W[f'finger{f}-{k}.L'][ids]
        pad = np.maximum(pad, (w > 0.5) * hump((V[ids] - a) @ (b - a) / ((b - a) @ (b - a))))
s = (V[ids] - wrist) @ along / np.linalg.norm(middle - wrist)
pad = np.maximum(pad, hump((s - 0.15) / 0.8) * (sum(W[f'finger{f}-{k}.L'][ids] for f in (1, 2, 3, 4, 5) for k in (2, 3)) < 0.1))
pad *= smooth(rest @ back, 0.35, 0.7)
P = P + (SKIN + 0.03 * pad[:, None]) * normals(P, split(quads))
def finer(P, Q):
    n, face = len(P), P[Q].mean(1)
    lines, mids = {}, np.zeros(Q.shape, int)
    for f, q in enumerate(Q):
        for i in range(4):
            key = tuple(sorted((q[i], q[(i + 1) % 4])))
            lines.setdefault(key, [len(lines), []])[1].append(f); mids[f, i] = lines[key][0]
    ends = np.array(list(lines)); sides = [v[1] for v in lines.values()]
    edge = P[ends].mean(1); inner = np.array([len(s) == 2 for s in sides])
    middle = edge.copy(); middle[inner] = edge[inner] / 2 + np.array([face[s].mean(0) for s in sides if len(s) == 2]) / 2
    count = np.bincount(Q.ravel(), minlength=n)[:, None]
    ring = np.zeros_like(P); np.add.at(ring, Q.ravel(), np.repeat(face, 4, 0))
    near = np.zeros_like(P); m = np.zeros((n, 1))
    for i in range(2): np.add.at(near, ends[:, i], edge); np.add.at(m, ends[:, i], 1)
    new = (ring / count + 2 * near / m + (count - 3) * P) / count
    edgy = np.unique(ends[~inner]); new[edgy] = P[edgy]
    a, b = n + mids, n + len(ends) + np.arange(len(Q))
    return np.concatenate([new, middle, face]), np.concatenate([np.stack([Q[:, i], a[:, i], b, a[:, i - 1]], 1) for i in range(4)])
P, Q = finer(np.concatenate([P, pad[:, None]], 1), quads)
pad = P[:, 3]; P = P[:, :3]
tri = split(Q)
# From the hand to the bar: z against the index, x out of the back of the hand turned to the left.
z = -bar; y = unit(-back - (-back @ z) * z); xx = np.cross(y, z)
turn = np.stack([xx, y, z])
P = (P - middle_of_bar) @ turn.T / 10
open(TO, 'wb').write(np.array([len(P), tri.size], '<u4').tobytes() + np.round(P * 1e5).astype('<i2').tobytes() + tri.astype('<u2').tobytes() + np.round(np.clip(pad, 0, 1) * 255).astype('u1').tobytes())
print(len(P), len(tri), os.path.getsize(TO), P.min(0).round(3), P.max(0).round(3), 'arm', ((wrist - joint('lowerarm02.L')) @ turn.T).round(2), 'wrist', ((wrist - middle_of_bar) @ turn.T / 10).round(3))
