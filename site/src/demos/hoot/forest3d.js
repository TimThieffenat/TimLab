// The trees of forest.json in 3D: a branch for each answer, a bunch of leaves for each end. What the answers exclude falls to
// the ground, and light climbs to what is left.
//   const { grown, show, move, clear } = createForest(group, trees);
//   grown[0].group.scale.setScalar(5);     each tree is 1 tall, and hidden until its group is visible
//   show(read(1, known), 3);               what forest.js reads, and how many questions are answered
//   move(grown[0], elapsed);               at each picture
//   clear();                               takes the trees away for good
import {
  BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh, MathUtils, Matrix4, Quaternion, Vector3,
} from 'three';
import { color, paint } from '../scene.js';

const FALL = 1100; // ms for a leaf to reach the ground
const GOLDEN = 2.4; // radians from one fork to the next
const UP = new Vector3(0, 1, 0);

// The shape of a tree 1 tall, from its nodes: the more visitors take a branch in the training, the thicker it is.
function grow({ question, right, share }, turn) {
  const count = question.length;
  const part = new Float64Array(count).fill(1); // of all visitors, how many come here
  const from = Array.from({ length: count }, () => new Vector3());
  const to = Array.from({ length: count }, () => new Vector3());
  const way = Array.from({ length: count }, () => UP.clone());
  const depth = new Uint8Array(count);
  const side = new Vector3();
  let high = 0;
  for (let node = 0; node < count; node++) {
    const long = (node ? 0.62 : 1.5) * part[node] ** 0.24 * (0.85 + 0.3 * Math.abs(Math.sin(node * 12.9)));
    to[node].copy(from[node]).addScaledVector(way[node], long);
    high = Math.max(high, to[node].y);
    if (question[node] < 0) continue;
    const around = turn + depth[node] * GOLDEN;
    [node + 1, right[node]].forEach((child, n) => {
      const goes = n ? 1 - share[node] : share[node];
      part[child] = part[node] * goes;
      depth[child] = depth[node] + 1;
      from[child].copy(to[node]);
      // Across the branch, on one side for no and the other for yes. The smaller one turns more.
      side.set(Math.cos(around), 0.1, Math.sin(around)).cross(way[node]).normalize().multiplyScalar(n ? 1 : -1);
      way[child].copy(way[node]).addScaledVector(side, 0.28 + 0.95 * (1 - goes)).addScaledVector(UP, 0.1).normalize();
    });
  }
  for (const spot of [...from, ...to]) spot.divideScalar(high);
  const top = to.reduce((best, spot) => (spot.y > best.y ? spot : best));
  return { from, to, part, count, top, ends: question.flatMap((asked, node) => (asked < 0 ? node : [])) };
}

// A few leaves around the end of a branch.
function bunch() {
  const [spots, normals] = [[], []];
  for (let n = 0; n < 7; n++) {
    const [turn, rise] = [n * GOLDEN, 0.9 - n * 0.27];
    const out = new Vector3(Math.cos(turn), rise, Math.sin(turn)).normalize();
    const across = new Vector3().crossVectors(out, UP).normalize().multiplyScalar(0.3);
    const [foot, tip] = [out.clone().multiplyScalar(0.1), out.clone()];
    const middle = out.clone().multiplyScalar(0.5).addScaledVector(UP, 0.12);
    const [a, b] = [middle.clone().sub(across), middle.clone().add(across)];
    for (const spot of [foot, a, tip, foot, tip, b]) {
      spots.push(...spot);
      normals.push(out.x * 0.6, 0.75, out.z * 0.6);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(spots, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  return geometry;
}

// Bright colors shine by themselves.
function shining(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * max(0.0, max(vColor.r, max(vColor.g, vColor.b)) - 0.6) * 1.8;');
  };
  material.customProgramCacheKey = () => 'hoot shining';
  return material;
}

export function createForest(world, trees) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [night, green, bright] = ['--night', '--green', '--sun'].map(color);
  const bark = night.clone().lerp(color('--steel'), 0.42);
  const dead = night.clone().lerp(color('--ember'), 0.22);
  const wood = shining(paint(0xffffff, { roughness: 0.9 }));
  const leafage = shining(paint(0xffffff, { roughness: 0.8, side: DoubleSide, envMapIntensity: 0.5 }));
  const twig = new CylinderGeometry(0.72, 1, 1, 6, 1, true).translate(0, 0.5, 0);
  const leaves = bunch();
  const [matrix, spot, turn, size, tint] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(), new Color()];

  const grown = trees.map((tree, index) => {
    const shape = grow(tree, index * 1.7);
    const group = new Group();
    const branches = new InstancedMesh(twig, wood, shape.count);
    const crown = new InstancedMesh(leaves, leafage, shape.ends.length);
    for (const mesh of [branches, crown]) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    branches.receiveShadow = false; // too thin: the shadow of each one would spot it
    crown.instanceMatrix.setUsage(DynamicDrawUsage);
    const ways = shape.from.map((from, node) => {
      const along = spot.subVectors(shape.to[node], from);
      const thick = 0.026 * shape.part[node] ** 0.42 + 0.0012;
      const long = along.length();
      turn.setFromUnitVectors(UP, along.normalize());
      branches.setColorAt(node, bark);
      return { from, turn: turn.clone(), thick, long };
    });
    // Each bunch falls under its branch, a little farther out.
    const fallen = shape.ends.map((node, n) => {
      const far = 0.05 + 0.1 * ((n * 0.382) % 1);
      return new Vector3(shape.to[node].x * 1.15 + Math.cos(n * GOLDEN) * far, 0.008, shape.to[node].z * 1.15 + Math.sin(n * GOLDEN) * far);
    });
    const turns = shape.ends.map((_, n) => new Quaternion().setFromAxisAngle(UP, n * 1.3));
    group.visible = false;
    world.add(group);
    return {
      group, branches, ways, crown, top: shape.top, ends: shape.ends, to: shape.to, part: shape.part, fallen, turns,
      sap: new Float32Array(shape.count), sapNow: new Float32Array(shape.count).fill(-1), // light in each branch
      left: new Float32Array(shape.ends.length).fill(1), leftNow: new Float32Array(shape.ends.length).fill(1), // 0 once it has fallen
      hope: new Float32Array(shape.ends.length), hopeNow: new Float32Array(shape.ends.length), // how much likelier than at first
      place: [0, 0, 0], strength: 0, busy: true, fresh: true,
    };
  });

  // reading comes from read() in forest.js, asked is the number of questions already answered.
  function show(reading, asked) {
    const strength = Math.min(1, asked / 6);
    reading.trees.forEach(({ here }, n) => {
      const tree = grown[n];
      tree.strength = strength;
      here.forEach((share, node) => (tree.sap[node] = strength * Math.sqrt(share)));
      tree.ends.forEach((node, end) => {
        const ratio = here[node] / tree.part[node];
        tree.left[end] = ratio < 0.12 ? 0 : 1;
        tree.hope[end] = MathUtils.clamp(Math.log2(Math.max(ratio, 1)) / 7, 0, 1);
      });
      tree.busy = true;
    });
  }

  function move(tree, elapsed) {
    if (!tree.busy && !tree.fresh) return;
    const ease = calm ? 1 : 1 - Math.exp(-elapsed / 260);
    let busy = false;
    const { sap, sapNow, ways } = tree;
    sap.forEach((goal, node) => {
      const now = sapNow[node];
      if (Math.abs(goal - now) < 0.002) return;
      busy = true;
      const next = now < 0 ? goal : Math.abs(goal - now) < 0.01 ? goal : now + (goal - now) * ease;
      sapNow[node] = next;
      // A branch without light withers, so that it never hides the one that shines.
      const thick = ways[node].thick * (1 - tree.strength * (0.5 - 0.62 * next));
      tree.branches.setMatrixAt(node, matrix.compose(ways[node].from, ways[node].turn, size.set(thick, ways[node].long, thick)));
      tree.branches.setColorAt(node, tint.copy(bark).lerp(bright, Math.min(1, next * 1.5)).multiplyScalar(1 + 0.55 * next * next));
    });
    if (busy) tree.branches.instanceColor.needsUpdate = tree.branches.instanceMatrix.needsUpdate = true;
    tree.ends.forEach((node, end) => {
      const goal = tree.left[end];
      const pace = elapsed / (FALL * (0.7 + 0.6 * ((end * 0.618) % 1)));
      const now = tree.leftNow[end];
      const left = calm ? goal : goal > now ? Math.min(goal, now + pace) : Math.max(goal, now - pace);
      const hope = Math.abs(tree.hope[end] - tree.hopeNow[end]) < 0.004 ? tree.hope[end] : tree.hopeNow[end] + (tree.hope[end] - tree.hopeNow[end]) * ease;
      if (left !== now || hope !== tree.hopeNow[end]) busy = true;
      else if (!tree.fresh) return;
      tree.leftNow[end] = left;
      tree.hopeNow[end] = hope;
      const down = (1 - left) ** 2;
      spot.lerpVectors(tree.to[node], tree.fallen[end], down);
      spot.x += 0.03 * Math.sin(left * 9 + end) * left * (1 - left) * 4;
      const wide = 0.05 * (1 + 0.7 * hope) * (1 - 0.35 * down);
      tree.crown.setMatrixAt(end, matrix.compose(spot, tree.turns[end], size.set(wide, wide * (1 - 0.85 * down), wide)));
      tint.copy(green).lerp(bright, 0.45 * ((end * 0.382) % 1)).lerp(bright, Math.min(1, hope * 1.6)).multiplyScalar(1 + 1.3 * hope * hope).lerp(dead, down);
      tree.crown.setColorAt(end, tint);
    });
    if (busy || tree.fresh) tree.crown.instanceMatrix.needsUpdate = tree.crown.instanceColor.needsUpdate = true;
    tree.fresh = false;
    tree.busy = busy;
  }

  function clear() {
    for (const { group, branches, crown } of grown) {
      group.removeFromParent();
      branches.dispose();
      crown.dispose();
    }
    for (const used of [twig, leaves, wood, leafage]) used.dispose();
  }

  return { grown, show, move, clear };
}
