// What the soldier is made of: dark cloth, pale plates and rubber straps. Shared by its whole body, in body.js, and by the
// hands that hold the carbine in Bullseye, in ../bullseye/weapon.js.
import { BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import file from '../../data/glove.bin?url';
import { solid } from '../parts.js';
import { color, metal, neon, paint } from '../scene.js';

export const soft = (wide, high, deep, x, y, z, edge = 0.008) => new RoundedBoxGeometry(wide, high, deep, 3, edge).translate(x, y, z);
export const tube = (from, to, size, x, y, end = size) => new CylinderGeometry(end, size, from - to, 20).rotateX(-Math.PI / 2).translate(x, y, (from + to) / 2);

// shine: more than 1 for plates that have to show from afar in a dark place.
export function armor(shine = 1) {
  const [ink, night, steel, mist, bright] = ['--ink', '--night', '--steel', '--mist', '--sun'].map(color);
  return {
    dark: metal(night.clone().lerp(ink, 0.35), { metalness: 0.55, roughness: 0.42 }),
    plate: paint(mist.clone().lerp(steel, 0.55).multiplyScalar(0.5 * shine), { roughness: 0.6 }), // the same armor as the runner of Parkour
    rubber: paint(ink.clone().lerp(night, 0.55), { roughness: 0.85 }),
    leather: paint(0xffffff, { vertexColors: true, roughness: 0.78, side: DoubleSide }),
    light: neon(bright, 2),
    glass: paint(0x050706, { metalness: 0.2, roughness: 0.12 }), // the visor
  };
}

// A piece of arm or leg, as [material, shapes]: a dark sleeve, plates over it, a cuff and two straps. It goes along z from its
// thin end, at 0, to its wide one. The large plates are toward y.
export function sleeve(long = 0.36, wide = 0.052, thin = 0.034) {
  const [l, r] = [long / 0.36, wide / 0.052];
  const ring = (size, deep, z) => tube(z + deep / 2, z - deep / 2, size, 0, 0);
  return [
    ['dark', [tube(long, -0.012, wide, 0, 0, thin), ring(thin + 0.0045, 0.016, 0.004)]],
    ['plate', [
      soft(0.052 * r, 0.018, 0.075 * l, 0, 0.041 * r, 0.085 * l), soft(0.058 * r, 0.02, 0.085 * l, 0, 0.046 * r, 0.172 * l, 0.009),
      ...[-1, 1].map((side) => soft(0.016, 0.034 * r, 0.12 * l, side * 0.043 * r, 0.008 * r, 0.13 * l, 0.007)),
    ]],
    ['rubber', [ring(0.0425 * r, 0.012, 0.062 * l), ring(0.05 * r, 0.012, 0.19 * l)]],
  ];
}

// The gloved hand, closed on a bar that runs along z through the origin, the index ahead: the left one, made by
// workshop/glove.py from the free hand of MakeHuman (CC0).
let shape;
async function gloveShape() {
  const [night, steel, mist] = ['--night', '--steel', '--mist'].map(color);
  const [cloth, plate] = [night.clone().lerp(steel, 0.08), mist.clone().lerp(steel, 0.7).multiplyScalar(0.42)];
  const buffer = await (await fetch(file)).arrayBuffer();
  const [points, corners] = new Uint32Array(buffer, 0, 2);
  const hand = new BufferGeometry();
  hand.setAttribute('position', new BufferAttribute(Float32Array.from(new Int16Array(buffer, 8, 3 * points), (value) => value / 1e5), 3));
  hand.setIndex(new BufferAttribute(new Uint16Array(buffer, 8 + 6 * points, corners), 1));
  const tints = [...new Uint8Array(buffer, 8 + 6 * points + 2 * corners, points)].flatMap((pad) => cloth.clone().lerp(plate, Math.min(1, Math.max(0, pad - 60) / 50)).toArray());
  hand.setAttribute('color', new BufferAttribute(Float32Array.from(tints), 3));
  hand.computeVertexNormals();
  return hand;
}

// Puts a glove in a group, side -1 for the left one. It arrives a moment later. done receives its mesh.
export function addGlove(group, side, material, done) {
  group.scale.x = -side; // the right one is the left one in a mirror
  (shape ??= gloveShape()).then((hand) => {
    const mesh = solid(hand, material);
    group.add(mesh);
    done?.(mesh);
  });
}
// Where the arm starts in the frame of the glove, and which way its elbow is when the wrist is straight.
export const WRIST = [0.084, -0.052, 0.045]; // times side for x
export const STRAIGHT = [0.93, 0.12, 0.35]; // same
