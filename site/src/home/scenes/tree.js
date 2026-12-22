// NeuroTrain: a decision tree cuts the ground in two, again and again, and draws its questions on the right.
// Then new points go down the tree.
import { BoxGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { growTree, walk } from './algorithms.js';
import { balls, closing, createGround, groups, high, link, low, pulse, stand } from './field.js';
import { crescents } from './learner.js';
import { add, ease, mix, paint } from './parts.js';

const CUT = 1.1; // seconds for each cut
const VISIT = 2.6; // seconds for each new point
const VISITORS = [[-0.7, 0.55], [0.75, -0.6], [0.3, 0.05]];

export const still = 9.5;
export const size = 32;
export const light = {};

export function create({ scene, look }) {
  stand(scene, [size / 2, size / 2, 34, 19]);
  look(size / 2, size / 2 + 0.2, 38, 0.6);
  const points = crescents(110);
  const nodes = growTree(points.map(({ at }) => at), points.map(({ group }) => group), 3);
  const cuts = nodes.filter((node) => node.left);
  cuts.forEach((node, k) => (node.time = 0.8 + k * CUT));
  const visits = 0.8 + cuts.length * CUT + 0.6;
  const loop = visits + VISITORS.length * VISIT + 1.2;

  const ground = createGround(scene, { x: 8.6, z: 16, cols: 17, rows: 17 });
  const dots = balls(scene, points.length + 1, 0.3);
  const paths = ground.spots.map((spot) => walk(nodes, spot));
  const routes = VISITORS.map((point) => walk(nodes, point));

  const glass = paint(color('--apple'), { transparent: true, opacity: 0.4 });
  const spot = ({ level, slot }) => [18.6 + (13.2 * (slot + 0.5)) / 2 ** level, 0.6, 9.2 + level * 4.6];
  for (const node of nodes) {
    node.material = paint(low.clone().lerp(high, node.value), { emissive: color('--sun') });
    node.mesh = add(scene, new BoxGeometry(1.2, 1.2, 1.2), node.material, ...spot(node));
    if (node.parent) node.link = link(scene, spot(node.parent), spot(node), paint(color('--steel')), 0.16);
    if (!node.left) continue;
    const [x0, z0] = ground.place(node.low);
    const [x1, z1] = ground.place(node.high);
    const [x, z] = ground.place([node.at, node.at]);
    node.wall = link(scene, ...(node.axis ? [[x0, 2, z], [x1, 2, z]] : [[x, 2, z0], [x, 2, z1]]), glass, 0.14);
    node.wall.scale.y = 26; // from the bottom of the ground to just above it
    node.wall.castShadow = false;
  }

  return (seconds) => {
    const t = seconds % loop;
    const open = closing(t, loop);
    const shown = (node) => (node ? open * ease(t, node.time, node.time + 0.6) : 1);
    ground.draw((n) => paths[n].reduce((value, node) => (node.parent ? mix(value, node.value, shown(node.parent)) : 0.5), 0.5));
    points.forEach(({ at, group }, n) => {
      const [x, z] = ground.place(at);
      dots.put(n, x, ground.top(at) + 0.25, z, 1, groups[group]);
    });

    const turn = Math.floor((t - visits) / VISIT);
    const visitor = VISITORS[turn];
    const since = (t - visits) % VISIT;
    const inside = visitor ? ease(since, 0, 0.4) * (1 - ease(since, VISIT - 0.4, VISIT)) : 0;
    const [x, z] = ground.place(visitor ?? [0, 0]);
    dots.put(points.length, x, ground.top(visitor ?? [0, 0]) + 0.6 + 3 * (1 - inside), z, 2.4 * inside, color('--apple'));
    dots.done();

    for (const node of nodes) {
      const size = shown(node.parent);
      node.mesh.visible = size > 0.01;
      node.mesh.scale.setScalar(Math.max(0.01, size));
      node.link?.grow(size);
      node.wall?.grow(shown(node));
      const step = visitor ? routes[turn].indexOf(node) : -1;
      const passed = step < 0 ? 0 : inside * ease(since, 0.3 + step * 0.35, 0.5 + step * 0.35);
      node.material.emissiveIntensity = 0.75 * Math.max(passed, node.left ? pulse(t, node.time, 1) : 0);
    }
  };
}
