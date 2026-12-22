// NeuroTrain: the seven optimizers walk down the same landscape, from the same point. Their names follow them.
import { BoxGeometry, Color, Mesh, SphereGeometry, Sprite, SpriteMaterial, TorusGeometry } from 'three';
import { color, drawnTexture, neon } from '../../demos/scene.js';
import { DEEPEST, LAND, landscape, roam, WALKERS } from './algorithms.js';
import { closing, copies, high, low, stand } from './field.js';
import { add, ease, mix, paint } from './parts.js';

const NAMES = Object.keys(WALKERS);
const STEPS = 400;
const PACE = 34; // steps in a second
const WAIT = 0.9; // before they leave
const LOOP = WAIT + STEPS / PACE + 2.6;
const [UNIT, TALL, BASE] = [2.05, 6.5, 1.3]; // size of 1 on the ground, of 1 in height, and what is under the lowest point
const RADIUS = 0.42;
const MARK = 3; // steps between two marks
const LABEL = 1.25; // height of a name
const TILT = 0.72;

export const still = WAIT + 170 / PACE;
export const size = 44;
export const light = {};

const along = (x) => (x - LAND[0] / 2) * UNIT + size / 2;
const down = (y) => (y - LAND[1] / 2) * UNIT + size / 2;
const up = (x, y) => BASE + landscape(x, y).height * TALL;

// Seen from above: dark in the hollows, green on the hills, with the height lines of a hiking map.
function map() {
  const [bottom, top] = [-0.1, 1.35];
  const shade = new Color();
  const texture = drawnTexture(768, (ctx) => {
    const image = ctx.createImageData(768, 768);
    for (let n = 0; n < 768 * 768; n++) {
      const { height, slope } = landscape(((n % 768) / 768) * LAND[0], (Math.floor(n / 768) / 768) * LAND[1]);
      const level = ((((height / 0.08) % 1) + 1) % 1) * 0.08;
      const line = Math.min(level, 0.08 - level) < 0.02 * Math.hypot(...slope); // the same width on any slope
      shade.copy(low).lerp(high, Math.min(1, Math.max(0, (height - bottom) / (top - bottom))));
      if (line) shade.lerp(color('--mist'), 0.28);
      shade.convertLinearToSRGB();
      image.data.set([shade.r * 255, shade.g * 255, shade.b * 255, 255], n * 4);
    }
    ctx.putImageData(image, 0, 0);
  });
  texture.colorSpace = 'srgb';
  return texture;
}

function relief() {
  const geometry = new BoxGeometry(LAND[0] * UNIT, 1, LAND[1] * UNIT, 128, 1, 80);
  const { position } = geometry.attributes;
  for (let n = 0; n < position.count; n++) {
    const top = position.getY(n) > 0;
    position.setY(n, top ? up(position.getX(n) / UNIT + LAND[0] / 2, position.getZ(n) / UNIT + LAND[1] / 2) : 0);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function sign(name) {
  const [font, back, front] = ['--text', '--ink', '--apple'].map((key) => getComputedStyle(document.documentElement).getPropertyValue(key));
  const texture = drawnTexture(512, (ctx) => {
    ctx.font = `600 88px ${font}`;
    const width = ctx.measureText(name).width + 48;
    ctx.fillStyle = back;
    ctx.fillRect(256 - width / 2, 198, width, 116);
    ctx.fillStyle = front;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 256, 260);
  });
  texture.colorSpace = 'srgb';
  const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, depthWrite: false }));
  sprite.scale.setScalar(LABEL * (512 / 124));
  return sprite;
}

export function create({ scene, look }) {
  stand(scene);
  look(size / 2, size / 2 - 1.2, 47, TILT);
  const side = paint(low);
  scene.add(new Mesh(relief(), [side, side, paint(0xffffff, { map: map(), roughness: 0.85 }), side, side, side]));
  const ground = scene.children.at(-1);
  ground.position.set(size / 2, 0, size / 2);
  ground.castShadow = ground.receiveShadow = true;
  const ring = add(scene, new TorusGeometry(1.5, 0.12, 8, 48), neon(color('--sun')), along(DEEPEST[0]), up(...DEEPEST) + 0.25, down(DEEPEST[1]));
  ring.rotation.x = Math.PI / 2;

  // One color for each way of walking: only the slope, with speed, with steps that adapt, with equal steps.
  const [plain, fast, adapting, equal] = [color('--sky'), color('--sun'), new Color('#e9c46a'), color('--apple')];
  const tints = [plain, fast, fast, adapting, adapting, adapting, equal];
  const paths = NAMES.map((name) => roam(WALKERS[name], STEPS));
  const signs = NAMES.map((name) => sign(name));
  signs.forEach((label) => scene.add(label));
  const lifts = NAMES.map((_, n) => n * LABEL); // the names of balls close together are stacked
  const count = Math.floor(STEPS / MARK);
  const marks = copies(scene, new SphereGeometry(0.13, 8, 6), NAMES.length * count);
  const dots = copies(scene, new SphereGeometry(RADIUS, 20, 14), NAMES.length, { roughness: 0.3 });
  // Side by side rather than one inside the other when they are at the same place.
  const aside = NAMES.map((_, n) => [Math.cos((n / NAMES.length) * 2 * Math.PI) * 0.6, Math.sin((n / NAMES.length) * 2 * Math.PI) * 0.6]);

  return (seconds, elapsed) => {
    const t = seconds % LOOP;
    const open = closing(t, LOOP) * ease(t, 0, 0.4);
    const step = Math.min(STEPS - 0.001, Math.max(0, (t - WAIT) * PACE));
    const from = Math.floor(step);
    const spots = paths.map((path, n) => {
      const [x, y] = path[from].map((value, axis) => mix(value, path[from + 1][axis], step - from) + aside[n][axis] / UNIT);
      return [along(x), up(x, y) + RADIUS, down(y)];
    });
    const follow = Math.min(1, elapsed * 6);
    const placed = []; // each name as low as it can be without covering those before it, as seen on the picture
    spots.forEach(([x, y, z], n) => {
      dots.put(n, x, y, z, open, tints[n]);
      const start = y * Math.sin(TILT) - z * Math.cos(TILT);
      let seen = start;
      for (const [ox, other] of placed) if (Math.abs(ox - x) < 5.5 && Math.abs(other - seen) < LABEL * 1.25) seen = other + LABEL * 1.25;
      placed.push([x, seen]);
      placed.sort((a, b) => a[1] - b[1]);
      lifts[n] = mix(lifts[n], (seen - start) / Math.sin(TILT), follow);
      signs[n].position.set(x, y + 1.3 + lifts[n], z);
      // Once they part ways, and never far from its ball.
      signs[n].material.opacity = open * ease(t, WAIT + 1.7, WAIT + 2.4) * (1 - ease(lifts[n], LABEL * 3.2, LABEL * 4.2));
      for (let k = 0; k < count; k++) {
        const [mx, my] = paths[n][k * MARK];
        marks.put(n * count + k, along(mx), up(mx, my) + 0.05, down(my), k * MARK <= step ? open : 0, tints[n]);
      }
    });
    dots.done();
    marks.done();
  };
}
