// NeuroTrain: three optimizers go down the same hill, side by side. A small hollow waits before the real bottom.
import { BoxGeometry, Color, ExtrudeGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, PlaneGeometry, Shape } from 'three';
import { color, drawnTexture, neon } from '../../demos/scene.js';
import { BOTTOM, descend, hill, OPTIMIZERS } from './algorithms.js';
import { balls, closing, copies, high, low, stand } from './field.js';
import { add, ease, mix, paint } from './parts.js';

const NAMES = ['SGD', 'Momentum', 'Lion'];
const STEPS = 200;
const PACE = 26; // steps in a second
const WAIT = 0.9; // before they leave
const LOOP = WAIT + STEPS / PACE + 2.6;
const [FROM, TO, START] = [-2.9, 10, 0.7]; // the flat top on the left holds the names
const [WIDE, TALL, BASE] = [2.4, 9, 0.8]; // size of 1 along the hill, of 1 in height, and what is under the bottom
const [LANE, GAP] = [4.6, 0.35];
const RADIUS = 0.95;
const MARK = 5; // steps between two marks: far apart when the ball is fast

export const still = WAIT + 62 / PACE;
export const size = 44;
export const light = {};

const across = (x) => (x - (FROM + TO) / 2) * WIDE + size / 2;
const up = (x) => BASE + hill(x).height * TALL;

function sign(name) {
  const font = getComputedStyle(document.documentElement).getPropertyValue('--text');
  const map = drawnTexture(512, (ctx) => {
    ctx.fillStyle = 'white';
    ctx.font = `600 88px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 256, 256);
  });
  const plane = new Mesh(new PlaneGeometry(7, 7), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  plane.rotation.x = -Math.PI / 2;
  return plane;
}

// One lane, cut out of the side view of the hill, dark at the bottom and green at the top.
function slab() {
  const shape = new Shape();
  shape.moveTo(across(FROM), 0);
  for (let n = 0; n <= 160; n++) shape.lineTo(across(mix(FROM, TO, n / 160)), up(mix(FROM, TO, n / 160)));
  shape.lineTo(across(TO), 0);
  const geometry = new ExtrudeGeometry(shape, { depth: LANE - GAP, bevelEnabled: false });
  const { position } = geometry.attributes;
  const shade = new Color();
  const tints = [];
  for (let n = 0; n < position.count; n++) {
    shade.copy(low).lerp(high, Math.max(0, position.getY(n) - BASE) / TALL).toArray(tints, n * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(tints, 3));
  return geometry;
}

export function create({ scene, look }) {
  stand(scene);
  look(size / 2, size / 2 - 5, 46, 0.9);
  const [bright, white] = [color('--sun'), color('--apple')];
  const geometry = slab();
  const ground = paint(0xffffff, { vertexColors: true, roughness: 0.8 });
  const lanes = NAMES.map((name, n) => {
    const z = size / 2 + (n - (NAMES.length - 1) / 2) * LANE;
    add(scene, geometry, ground, 0, 0, z - (LANE - GAP) / 2);
    add(scene, new BoxGeometry(0.4, 0.12, LANE - GAP), neon(bright, 0.9), across(BOTTOM), up(BOTTOM), z);
    const label = sign(name);
    label.position.set(across(-1.45), up(FROM) + 0.03, z);
    scene.add(label);
    return { z, path: descend(OPTIMIZERS[name], (x) => 32 * hill(x).slope, START, STEPS) };
  });
  const count = Math.floor(STEPS / MARK);
  const marks = copies(scene, new BoxGeometry(0.28, 0.1, 0.28), NAMES.length * count);
  const dots = balls(scene, NAMES.length, RADIUS);

  return (seconds) => {
    const t = seconds % LOOP;
    const open = closing(t, LOOP) * ease(t, 0, 0.4);
    const step = Math.min(STEPS - 0.001, Math.max(0, (t - WAIT) * PACE));
    const from = Math.floor(step);
    lanes.forEach(({ z, path }, n) => {
      const x = mix(path[from], path[from + 1], step - from);
      // The ball rests on the ground, straight out from the slope.
      const tilt = Math.atan((hill(x).slope * TALL) / WIDE);
      dots.put(n, across(x) - Math.sin(tilt) * RADIUS, up(x) + Math.cos(tilt) * RADIUS, z, open, bright);
      for (let k = 0; k < count; k++) {
        marks.put(n * count + k, across(path[k * MARK]), up(path[k * MARK]) + 0.04, z, k * MARK <= step ? open : 0, white);
      }
    });
    dots.done();
    marks.done();
  };
}
