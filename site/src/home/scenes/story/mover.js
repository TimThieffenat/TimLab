// Under Mover: two of its rooms seen from above, played by the real network with the real rules.
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildBodies, buildLoose } from '../../../demos/blocks/view.js';
import { Mover, ROOMS, STEP_MS } from '../../../demos/mover/game.js';
import { legs, timeline } from '../../../demos/mover/networks.js';
import { predict } from '../../../demos/neurotrain.js';
import { color } from '../../../demos/scene.js';
import { copies } from '../field.js';
import { mix } from '../parts.js';
import { clock, light, middle, size, tray } from './tools.js';

const UNIT = 1.8; // tiles for one meter
const REST = 30; // steps once the block is there
const [gray, green] = [color('--steel'), color('--green')];
const { head } = timeline.at(-1);

const room = (name) => ({
  size, light, still: 6,
  create(stage) {
    tray(stage, 21);
    const { scene } = stage;
    let game, before, now, rest;
    const look = () => [game.slider.slice(0, 3), ...ROOMS.find((one) => one.name === name).helpers.concat([[]]).map((_, block) => game.where(block))];
    const restart = () => {
      game = new Mover(ROOMS.find((one) => one.name === name));
      [before, rest] = [look(), 0];
      now = before;
    };
    restart();
    const box = (parts, n, [x0, y0, z0, x1, y1, z1], tint) =>
      parts.put(n, middle + ((x0 + x1) / 2) * UNIT, 0.1 + ((y0 + y1) / 2) * UNIT, middle + ((z0 + z1) / 2) * UNIT, [(x1 - x0) * UNIT, (y1 - y0) * UNIT, (z1 - z0) * UNIT], tint);
    const fixed = copies(scene, new RoundedBoxGeometry(1, 1, 1, 2, 0.02), game.blocks.length + 1, { roughness: 0.6 });
    game.blocks.forEach((block, n) => box(fixed, n, block, gray));
    const [gx, gy, gz] = game.button;
    box(fixed, game.blocks.length, [gx - 0.5, gy, gz - 0.5, gx + 0.5, gy + 0.04, gz + 0.5], green);
    fixed.done();
    const { runner } = buildBodies();
    const bodies = [runner, ...now.slice(1).map((_, block) => buildLoose(block === 0))];
    for (const body of bodies) body.scale.setScalar(UNIT);
    scene.add(...bodies);
    const tick = clock(STEP_MS, () => {
      if (game.done) return void (++rest > REST && restart());
      if (!game.errand) game.think(head);
      game.step(predict(legs, game.observe()));
      [before, now] = [now, look()];
    });
    return (seconds, elapsed) => {
      const late = tick(elapsed);
      const share = game.done ? 1 : late;
      now.forEach((end, n) => {
        const [x, y, z] = end.map((value, axis) => mix(before[n][axis], value, share));
        bodies[n].position.set(middle + x * UNIT, 0.1 + y * UNIT, middle + z * UNIT);
      });
      const [vx, vz] = [game.slider[3], game.slider[5]];
      if (Math.abs(vx) + Math.abs(vz) > 0.05) {
        const gap = Math.atan2(-vz, vx) - runner.rotation.y;
        runner.rotation.y += Math.atan2(Math.sin(gap), Math.cos(gap)) * (1 - Math.exp(-elapsed / 0.09));
      }
      runner.busy.visible = game.held >= 0;
      runner.free.visible = game.held < 0;
    };
  },
});

export const across = room('gap');
export const helped = room('ledge');
