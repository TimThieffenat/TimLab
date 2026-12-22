// RiffFinder: a guitar neck (or a bass, with 4 strings), and a tuner that lights up. Each string starts out of tune and is brought to the middle.
import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { add, ease, paint } from './parts.js';

const LENGTH = 15;
const TURN = 3.2; // seconds for one string
const LIGHTS = 21;

export const still = 1.9;
export const size = 16;
export const light = { bloom: 0.45, daylight: 0.6 };

export function create({ scene, look }, count = 6) {
  scene.background = color('--ink');
  const middle = size / 2;
  add(scene, new BoxGeometry(LENGTH + 2, 0.5, 5), paint(color('--night').lerp(color('--steel'), 0.12)), middle, -0.25, middle + 1.4);
  const metal = paint(color('--steel'), { roughness: 0.3, metalness: 0.3 });
  const frets = [0.6, 3.7, 6.6, 9.3, 11.9, 14.3];
  for (const x of frets) add(scene, new CylinderGeometry(0.08, 0.08, 5, 12), metal, x, 0.03, middle + 1.4).rotation.x = Math.PI / 2;
  for (const x of [5.15, 10.6]) add(scene, new CylinderGeometry(0.28, 0.28, 0.04, 24), paint(color('--sky')), x, 0.01, middle + 1.4);

  const strings = Array.from({ length: count }, (_, n) => {
    const thick = (count === 4 ? 0.15 : 0.1) - n * 0.013;
    const geometry = new CylinderGeometry(thick, thick, LENGTH + 2, 10, 60).rotateZ(Math.PI / 2);
    const mesh = add(scene, geometry, paint(color('--sky'), { roughness: 0.3, emissive: color('--sun'), emissiveIntensity: 0 }), middle, 0.36, middle + 3.4 - (n * 4) / (count - 1));
    return { mesh, rest: geometry.attributes.position.array.slice() };
  });

  const lights = Array.from({ length: LIGHTS }, (_, n) => {
    const center = (LIGHTS - 1) / 2;
    const tall = n === center ? 1.7 : n % 5 === 0 ? 1.2 : 0.8;
    const material = paint(color('--night').lerp(color('--steel'), 0.4), { emissive: color('--sun'), emissiveIntensity: 0 });
    return add(scene, new BoxGeometry(0.3, tall, 0.3), material, middle + (n - center) * 0.62, tall / 2 - 0.2, middle - 2.6);
  });
  const needle = add(scene, new SphereGeometry(0.24, 24, 16), paint(color('--apple'), { emissive: color('--apple'), emissiveIntensity: 1.2 }), middle, 2, middle - 2.6);
  look(middle, middle + 0.3, 15.4, 0.75);

  return (seconds) => {
    const turn = Math.floor(seconds / TURN);
    const t = seconds % TURN;
    const active = turn % count;
    // Out of tune by up to one half of the scale, on one side then the other.
    const start = (turn % 2 ? 1 : -1) * (0.55 + 0.4 * ((turn * 0.618) % 1));
    const off = start * (1 - ease(t, 0.5, 2)) + 0.02 * Math.sin(seconds * 9);
    const tuned = ease(t, 1.9, 2.1) * (1 - ease(t, 3, TURN));
    const at = ((off + 1) / 2) * (LIGHTS - 1);
    needle.position.x = middle + off * ((LIGHTS - 1) / 2) * 0.62;
    lights.forEach(({ material }, n) => {
      const near = Math.max(0, 1 - Math.abs(n - at) / 1.6);
      material.emissiveIntensity = 1.7 * Math.max(near * 0.6, tuned * (1 - Math.abs(n - (LIGHTS - 1) / 2) / 7));
    });
    strings.forEach(({ mesh, rest }, n) => {
      const swing = n === active ? 0.17 * Math.exp(-t * 0.75) * Math.min(1, t * 12) * Math.sin(seconds * (38 + n * 5)) : 0;
      mesh.material.emissiveIntensity = n === active ? 0.7 + 1.1 * tuned : 0;
      const { position } = mesh.geometry.attributes;
      for (let v = 0; v < position.count; v++) {
        position.setZ(v, rest[v * 3 + 2] + swing * Math.cos((rest[v * 3] / (LENGTH + 2)) * Math.PI));
      }
      position.needsUpdate = true;
    });
  };
}
