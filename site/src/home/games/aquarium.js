// The room at the top of the Sandbox page, where the characters of the games live together (demos/aquarium/room.js). The
// room, the robot, the cat and the mouse are drawn by demos/blocks/view.js, and the others by their own games.
import { Group, Matrix4, Vector3 } from 'three';
import { calm } from '../../calm.js';
import brains from '../../data/aquarium.json';
import eye from '../../data/bullseye/eye.json';
import shooterAI from '../../data/bullseye/0240.json';
import snakeAI from '../../data/timelines/snake/0-0.json';
import { place } from '../../demos/aquarium/flight.js';
import { onRoad, TILE } from '../../demos/aquarium/road.js';
import { BLOCKS, CELL, Room, TICK_MS } from '../../demos/aquarium/room.js';
import { buildShooter } from '../../demos/aquarium/shooter.js';
import { BODY, CRATE, createBlocksView } from '../../demos/blocks/view.js';
import { blend } from '../../demos/parts.js';
import { SIDE } from '../../demos/aquarium/game.js';
import { brainOf, stages } from '../../demos/chase/networks.js';
import { blend as glide } from '../../demos/dogfight/frame.js';
import { FX, THROTTLE, UX } from '../../demos/dogfight/game.js';
import { brainOf as pilotOf, stages as flights } from '../../demos/dogfight/networks.js';
import { buildPlane } from '../../demos/dogfight/plane.js';
import { latest } from '../../demos/highway/stages.js';
import { createVapor } from '../../demos/highway/vapor.js';
import { createOwl } from '../../demos/hoot/owl.js';
import { buildCar } from '../../demos/racer/view.js';
import { color, createSparks, inSlices } from '../../demos/scene.js';
import { along, buildApple, buildBody, buildHead, buildSkin } from '../../demos/snake/view.js';

const facing = (x, z) => -Math.atan2(z, x); // of a drawing that looks toward +x

// Zoom, its thrusters and its crashes, as in demos/highway/view.js but seen from above.
const JETS = { under: [0, -1, 0], back: [-1, 0, 0], front: [1, 0, 0], left: [0, 0, -1], right: [0, 0, 1] };
function buildZoom({ world, camera, sun }) {
  const { car, front, brakes, jets } = buildCar(color('--sun'));
  car.scale.setScalar(2.8 * TILE);
  const flats = new Group(); // its shadow and its light stay on the ground
  flats.scale.copy(car.scale);
  flats.add(...car.children.filter(({ geometry }) => geometry?.type === 'PlaneGeometry'));
  car.rotation.order = 'YXZ';
  world.add(car, flats);
  const vapor = createVapor(world, sun);
  const sparks = createSparks(world, 40);
  const spots = Object.entries(jets).flatMap(([name, places]) => places.map((place) => ({ name, place, at: new Vector3(), way: new Vector3() })));
  const lamps = new Vector3();
  let wreck = 0; // ms since the crash
  return ({ car: { crashed, car: now }, action, before }, share, elapsed) => {
    const [x, y, s, aside] = ['x', 'y', 's', 'aside'].map((key) => before.car[key] + (now[key] - before.car[key]) * share);
    const [ax, az, hx, hz] = onRoad(x, s);
    if (crashed && !wreck) sparks.burst({ x: ax, z: az }, color('--ember').lerp(color('--mist'), 0.5).multiplyScalar(3), [hx, hz], 0.4, 900);
    wreck = crashed ? wreck + elapsed : 0;
    const age = calm ? 0 : Math.min(1, wreck / 900);
    car.position.set(ax, 0.012 + y * TILE + 3 * age * (1 - age), az);
    car.rotation.set(aside * (y > 0.01 ? 0.12 : 0.04) + 2 * Math.PI * age, facing(hx, hz) - Math.atan2(aside, now.ahead), y > 0.01 ? Math.max(-0.25, Math.min(0.25, now.up * 0.09)) : 0);
    flats.position.set(ax, 0.012, az);
    flats.rotation.y = car.rotation.y;
    for (const wheel of front) wheel.rotation.y = -0.3 * action[0];
    const works = now.fuel > 0 && !crashed;
    for (const lamp of brakes) lamp.visible = !crashed && (action[1] < 0 || (works && action[6] > 0.1));
    const power = { under: y > 0.01 ? action[3] : 0, back: action[4], front: action[6], left: action[5], right: -action[5] };
    car.updateMatrixWorld();
    for (const { name, place, at, way } of spots) {
      if (works) vapor.blow(car.localToWorld(at.set(...place)), way.set(...JETS[name]).transformDirection(car.matrixWorld), Math.max(0, power[name]), elapsed);
    }
    vapor.update(elapsed, camera, 0, car.localToWorld(lamps.set(-0.21, 0.1, 0)));
    sparks.update(elapsed);
  };
}

function buildSnake(world) {
  const coat = buildSkin(color('--sun'));
  const { body, bend } = buildBody(coat.skin, 90);
  const { head, eyes, tongue } = buildHead(coat);
  const apple = buildApple();
  const board = new Group().add(body, head, apple);
  board.position.y = 0.012;
  board.scale.setScalar(CELL);
  world.add(board);
  return ({ snake, tail }, share, now) => { // as in demos/snake/view.js: half a cell late, to turn before the corners
    const path = tail ? [...snake.body, tail] : snake.body;
    const start = 1.5 - share;
    const length = snake.body.length - 1.5 - (tail ? 0 : 1 - share);
    bend((far) => along(path, start + far), { length });
    const [[x, z], [bx, bz]] = [along(path, start), along(path, start + 0.1)];
    head.position.set(x, 0.4, z);
    head.rotation.y = facing(x - bx, z - bz);
    tongue.scale.x = Math.max(0.01, Math.sin((now % 2300) / 110)) * (now % 2300 < 690 ? 1 : 0.01);
    for (const eye of eyes) eye.scale.x = now % 3200 < 130 ? 0.2 : 1;
    apple.visible = Boolean(snake.food);
    if (snake.food) apple.position.set(snake.food[0] + 0.5, 0.34 + 0.05 * Math.sin(now / 350), snake.food[1] + 0.5);
  };
}

// The plane of Dogfight, as in demos/dogfight/view.js.
function buildFlight(world) {
  const plane = buildPlane(1);
  plane.scale.setScalar(0.065);
  world.add(plane, plane.lights);
  const [nose, roof, wing, turn] = [new Vector3(), new Vector3(), new Vector3(), new Matrix4()];
  return ({ flight, before }, share, elapsed) => {
    const now = glide(before.plane, flight.plane, share);
    plane.position.set(...place(now));
    nose.fromArray(now, FX);
    roof.fromArray(now, UX);
    wing.crossVectors(nose, roof);
    plane.quaternion.setFromRotationMatrix(turn.makeBasis(wing, roof, nose.negate()));
    plane.burn(now[THROTTLE], elapsed);
  };
}

export function aquarium(canvas) {
  const view = createBlocksView(canvas, { floating: true });
  if (!view) return null;
  const last = stages.length - 1;
  const room = new Room({ owl: brains.bird, cat: brainOf(0, last, 0), mouse: brainOf(1, last, 0), legs: brains.legs, car: latest.model, snake: snakeAI.at(-1).model, shooter: { eye, ...shooterAI }, plane: pilotOf(flights.length - 1) });
  view.setPlace({ blocks: BLOCKS, room: [0, 0, SIDE, SIDE, 3] });
  const { world } = view;
  const moveSnake = buildSnake(world);

  const moveZoom = buildZoom(view);
  const moveShooter = buildShooter(world);
  const movePlane = buildFlight(world);
  const owl = createOwl();
  owl.group.scale.setScalar(1.1);
  world.add(owl.group);
  let [now, wings] = [0, 1];

  // Nobody stands still in the first picture.
  inSlices((function* () { for (let n = 0; n < 100; n++) yield room.tick(); })());

  const player = (kind, before, after, share) => ({ kind, at: blend(before, after, share).slice(0, 3), way: [after[3], after[5]], holds: after[7] >= 0 });
  function draw(progress, elapsed) {
    now += elapsed;
    const { before } = room;
    const share = (name) => room.share(name, progress);
    const [cat, mouse] = room.game.sliders;
    const { robot } = room;
    const crates = robot.crates.map((o, n) => {
      const [from, to] = [before.robot.crates[n], o].map((box) => [box[0] + CRATE / 2, box[1], box[2] + CRATE / 2]);
      return Math.hypot(...to.map((value, axis) => value - from[axis])) > BODY ? to : blend(from, to, share('robot'));
    });
    view.draw({
      players: [
        { ...player('runner', before.robot.at, robot.slider, share('robot')), block: crates[robot.held] },
        player('cat', before.cat, cat, share('cat')), player('mouse', before.mouse, mouse, share('mouse')),
      ],
      crates: crates.map((at, n) => ({ at, cargo: n === 0 })), whole: true, elapsed,
    });

    moveZoom(room, share('car'), elapsed);
    moveShooter(room, share('shooter'), elapsed);
    movePlane(room, share('plane'), elapsed);

    const flying = blend(before.owl, room.owl, share('owl'));
    owl.group.position.set(flying[0], flying[1] - 0.5, flying[2]);
    owl.group.rotation.y = Math.atan2(flying[5], flying[6]);
    owl.group.rotation.x = 0.35 * Math.min(1, flying[3]);
    // A flap: the wings go down at once, then rise slowly.
    wings += ((flying[4] > 0.9 ? 0.75 : 1.9) - wings) * (1 - Math.exp(-elapsed / 70));
    owl.update({ elapsed, look: [0, -0.3], flap: wings });

    moveSnake(room, share('snake'), now);
  }
  return { stepMs: TICK_MS, step: () => room.tick(), draw };
}
