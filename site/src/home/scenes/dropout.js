// NeuroTrain: dropout. At each training step, some neurons go dark and lose their connections. In the end, all of them work.
import { BoxGeometry, Color, InstancedMesh, Object3D } from 'three';
import { color } from '../../demos/scene.js';
import { balls, stand } from './field.js';
import { ease, mix, paint } from './parts.js';

const LAYERS = [4, 8, 8, 3];
const STEP = 1.7; // seconds for one training step
const STEPS = 6; // the last one with every neuron
const DROPPED = 3; // in each hidden layer

export const still = 1;
export const size = 32;
export const light = {};

export function create({ scene, look }) {
  stand(scene, [size / 2, size / 2, 33, 20.5]);
  look(size / 2, size / 2, 39, 0.4);
  const neurons = LAYERS.flatMap((count, layer) =>
    Array.from({ length: count }, (_, n) => ({ layer, x: 2 + layer * 9.33, z: size / 2 + (n - (count - 1) / 2) * 2.35 })));
  const links = neurons.flatMap((from) => neurons.filter((to) => to.layer === from.layer + 1).map((to) => [from, to]));
  for (const neuron of neurons) neuron.on = Array(STEPS).fill(1);
  for (const layer of [1, 2]) {
    for (let step = 0; step < STEPS - 1; step++) {
      const mine = neurons.filter((neuron) => neuron.layer === layer);
      for (let n = 0; n < DROPPED; n++) mine.splice(Math.floor(Math.random() * mine.length), 1)[0].on[step] = 0;
    }
  }

  const dots = balls(scene, neurons.length, 0.8);
  const lines = new InstancedMesh(new BoxGeometry(1, 0.09, 0.09), paint(0xffffff), links.length);
  lines.frustumCulled = false;
  scene.add(lines);
  const pose = new Object3D();
  const tint = new Color();
  const [off, rest, lit] = [color('--night'), color('--steel'), color('--sun')];
  const faint = color('--night').lerp(color('--steel'), 0.35);

  return (seconds) => {
    const step = Math.floor(seconds / STEP) % STEPS;
    const since = seconds % STEP;
    const change = ease(since, 0, 0.3);
    // The signal crosses the network from left to right.
    const signal = (layer) => ease(since, 0.3 + layer * 0.25, 0.5 + layer * 0.25) * (1 - ease(since, STEP - 0.25, STEP));
    for (const neuron of neurons) neuron.now = mix(neuron.on[(step + STEPS - 1) % STEPS], neuron.on[step], change);
    neurons.forEach(({ layer, x, z, now }, n) => {
      tint.copy(off).lerp(rest, now).lerp(lit, now * signal(layer));
      dots.put(n, x, 0.8, z, 0.55 + 0.45 * now, tint);
    });
    dots.done();
    links.forEach(([from, to], n) => {
      const alive = from.now * to.now;
      const [dx, dz] = [to.x - from.x, to.z - from.z];
      pose.position.set((from.x + to.x) / 2, 0.5, (from.z + to.z) / 2);
      pose.rotation.y = -Math.atan2(dz, dx);
      pose.scale.set(Math.hypot(dx, dz) * alive, alive, alive);
      pose.updateMatrix();
      lines.setMatrixAt(n, pose.matrix);
      lines.setColorAt(n, tint.copy(faint).lerp(lit, 0.45 * signal(from.layer + 0.6)));
    });
    lines.instanceMatrix.needsUpdate = true;
    lines.instanceColor.needsUpdate = true;
  };
}
