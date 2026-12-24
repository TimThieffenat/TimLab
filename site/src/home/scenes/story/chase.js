// Under Cat and Mouse: the target of each one, a loose block used as a step, and how the balance tips. The bodies are those of
// the game (demos/blocks/view.js), four times larger.
import { BoxGeometry, RingGeometry } from 'three';
import { BODY, buildBodies, buildLoose, CRATE } from '../../../demos/blocks/view.js';
import { color, neon, paint } from '../../../demos/scene.js';
import { closing } from '../field.js';
import { add, ease, mix } from '../parts.js';
import { light, middle, rod, size, tray } from './tools.js';

const BIG = 5;
const TALL = BODY * BIG;
const stone = color('--steel').lerp(color('--night'), 0.45);

// One of the bodies, with a function to move it. holds: its hands up.
function player(scene, body) {
  scene.add(body);
  return ({ x, y = 0.05, z = middle, heading = 0, pitch = 0, holds = false, open = 1 }) => {
    body.scale.setScalar(BIG * Math.max(open, 0.001));
    body.position.set(x, y, z);
    body.rotation.set(0, -heading, pitch, 'YZX');
    body.busy.visible = holds;
    body.free.visible = !holds;
  };
}

function block(scene, wide, high, deep, x, y, z) {
  const mesh = add(scene, new BoxGeometry(wide, high, deep), paint(stone, { roughness: 0.6 }), x, y + high / 2, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export const shelter = {
  size, light, still: 1.2,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const { cat, mouse } = buildBodies();
    const [hunter, prey] = [player(scene, cat), player(scene, mouse)];
    const sight = rod(scene, color('--sun'), 0.14, 1.6);
    const spot = add(scene, new RingGeometry(1.7, 2.1, 4).rotateZ(Math.PI / 4).rotateX(-Math.PI / 2), neon(color('--sun'), 0.9), 0, 0.12);
    // The corners, in the order in which the mouse runs to them. The cat follows, half a side late.
    const corners = [[5, 9.5], [27, 9.5], [27, 22.5], [5, 22.5]];
    const along = (t) => {
      const [side, share] = [Math.floor(t) % 4, t % 1];
      const [[ax, az], [bx, bz]] = [corners[side], corners[(side + 1) % 4]];
      const at = ease(share, 0, 1);
      return { x: mix(ax, bx, at), z: mix(az, bz, at), heading: Math.atan2(bz - az, bx - ax), goal: [bx, bz] };
    };
    return (seconds) => {
      const t = seconds / 1.8;
      const [ahead, behind] = [along(t + 0.6), along(t)];
      prey(ahead);
      hunter({ ...behind, heading: Math.atan2(ahead.z - behind.z, ahead.x - behind.x) });
      sight(behind.x, behind.z, ahead.x, ahead.z);
      spot.position.set(ahead.goal[0], 0.12, ahead.goal[1]);
    };
  },
};

export const step = {
  size, light, still: 5.6,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const climber = player(scene, buildBodies().mouse);
    const crate = buildLoose();
    scene.add(crate);
    const [LEFT, TOP, LOW] = [20, 1.6 * BIG, CRATE * BIG]; // the high block, and the loose one that makes it reachable
    block(scene, 10, TOP, 12, LEFT + 5, 0, middle);
    const edge = add(scene, new BoxGeometry(0.16, 0.16, 12), neon(color('--sun'), 0.9), LEFT, TOP, middle);
    edge.castShadow = false;
    const [START, STAND, DOWN] = [7, 11.5, LEFT - LOW / 2 - 0.1]; // where the loose block is taken, dropped from, and left
    const hop = (share, from, to, high) => mix(from, to, share) + high * 4 * share * (1 - share);
    return (seconds) => {
      const t = seconds % 8;
      const open = closing(t, 8);
      const go = ease(t, 1.2, 2.4);
      const drop = ease(t, 2.6, 3.1);
      const [first, second] = [ease(t, 3.8, 4.5), ease(t, 4.9, 5.6)];
      const x = mix(mix(mix(START, STAND, go), DOWN, first), LEFT + 4, second);
      const y = second > 0 ? hop(second, LOW, TOP, 1.6) : hop(first, 0, LOW, 1.6);
      const holds = t > 0.8 && t < 2.6;
      climber({ x, y: y + 0.05, holds, open });
      const lift = ease(t, 0.7, 1);
      crate.scale.setScalar(BIG * Math.max(open, 0.001));
      crate.position.set(drop > 0 ? mix(STAND, DOWN, drop) : mix(START + 3.8 * (1 - lift), STAND, go), 0.05 + TALL * (drop > 0 ? 1 - drop * drop : lift), middle);
    };
  },
};

export const seesaw = {
  size, light, still: 1.4,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const { cat, mouse } = buildBodies();
    const [left, right] = [player(scene, cat), player(scene, mouse)];
    const plank = block(scene, 26, 0.5, 6, middle, 2.75, middle);
    const pivot = block(scene, 2.2, 2.2, 6.4, middle, 0.5, middle);
    pivot.rotation.z = Math.PI / 4;
    return (seconds) => {
      // One side finds something new and wins; the other one answers.
      const turn = (seconds / 3) % 2;
      const tilt = 0.2 * mix(...(turn < 1 ? [1, -1] : [-1, 1]), ease(turn % 1, 0.35, 0.65));
      plank.rotation.z = tilt;
      const stand = (far) => ({ x: middle + far * Math.cos(tilt), y: 3.3 + far * Math.sin(tilt) });
      left({ ...stand(-9), pitch: tilt });
      right({ ...stand(9), heading: Math.PI, pitch: -tilt });
    };
  },
};
