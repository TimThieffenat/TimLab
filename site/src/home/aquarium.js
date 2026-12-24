// The room at the top of the Sandbox page, where the characters of the games live together (demos/aquarium/room.js). The
// room, the robot, the cat and the mouse are drawn by demos/blocks/view.js, and the others by their own games.
import { BackSide, Group, Mesh, Path, Shape, ShapeGeometry } from 'three';
import brains from '../data/aquarium.json';
import racerAI from '../data/racer/09.json';
import snakeAI from '../data/timelines/snake/0-64.json';
import { BLOCKS, CELL, Room, TICK_MS, TRACK } from '../demos/aquarium/room.js';
import { BODY, CRATE, createBlocksView } from '../demos/blocks/view.js';
import { SIDE } from '../demos/aquarium/game.js';
import { brainOf, stages } from '../demos/chase/networks.js';
import { createOwl } from '../demos/hoot/owl.js';
import { legs } from '../demos/mover/networks.js';
import { ROAD } from '../demos/racer/game.js';
import { buildCar } from '../demos/racer/view.js';
import { color, neon, paint, worn } from '../demos/scene.js';
import { along, buildApple, buildBody, buildHead, buildSkin } from '../demos/snake/view.js';

const mix = (a, b, share) => a.map((value, n) => value + (b[n] - value) * share);
const turnTo = (from, to, share) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * share;
const facing = (x, z) => -Math.atan2(z, x); // of a drawing that looks toward +x

// A flat band that goes around the rectangle of the track, as wide as the road plus an edge.
function band(edge, high) {
  const half = ROAD + edge;
  const outline = (shape, by, corner) => { // by: how far from the middle of the road
    const [x0, y0, x1, y1] = [0.5 - by, 0.5 - by, TRACK.wide - 0.5 + by, TRACK.deep - 0.5 + by];
    shape.moveTo(x0 + corner, y0).lineTo(x1 - corner, y0).absarc(x1 - corner, y0 + corner, corner, -Math.PI / 2, 0)
      .lineTo(x1, y1 - corner).absarc(x1 - corner, y1 - corner, corner, 0, Math.PI / 2)
      .lineTo(x0 + corner, y1).absarc(x0 + corner, y1 - corner, corner, Math.PI / 2, Math.PI)
      .lineTo(x0, y0 + corner).absarc(x0 + corner, y0 + corner, corner, Math.PI, 1.5 * Math.PI);
    return shape;
  };
  const shape = outline(new Shape(), half, 0.5 + half);
  shape.holes.push(outline(new Path(), -half, 0.5 - half));
  return new ShapeGeometry(shape, 16).rotateX(Math.PI / 2).scale(TRACK.tile, 1, TRACK.tile).translate(TRACK.x, high, TRACK.z);
}

function buildTrack(world) {
  const [ink, night, sun] = ['--ink', '--night', '--sun'].map(color);
  const lay = (shape, material) => {
    const sheet = new Mesh(shape, material);
    sheet.receiveShadow = true;
    world.add(sheet);
  };
  const line = neon(sun, 0.7);
  line.side = BackSide; // a flat shape laid down shows its back
  lay(band(0.035, 0.006), line);
  lay(band(0, 0.012), worn(paint(ink.clone().lerp(night, 0.5), { roughness: 0.85, side: BackSide }), 3));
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

export function aquarium(canvas) {
  const view = createBlocksView(canvas, { floating: true });
  if (!view) return null;
  const last = stages.length - 1;
  const room = new Room({ owl: brains.bird, cat: brainOf(0, last, 0), mouse: brainOf(1, last, 0), legs, car: racerAI.model, snake: snakeAI.at(-1).model });
  view.setPlace({ blocks: BLOCKS, room: [0, 0, SIDE, SIDE, 3] });
  const { world } = view;
  buildTrack(world);
  const moveSnake = buildSnake(world);

  const { car, front, brakes } = buildCar(color('--sun'));
  car.scale.multiplyScalar(TRACK.tile);
  const owl = createOwl();
  owl.group.scale.setScalar(1.1);
  world.add(car, owl.group);
  let [now, wings] = [0, 1];

  for (let n = 0; n < 300; n++) room.tick(); // nobody stands still in the first picture

  const player = (kind, before, after, share) => ({ kind, at: mix(before, after, share).slice(0, 3), way: [after[3], after[5]], holds: after[7] >= 0 });
  function draw(progress, elapsed) {
    now += elapsed;
    const { before } = room;
    const share = (name) => room.share(name, progress);
    const [cat, mouse] = room.game.sliders;
    const { robot } = room;
    const crates = robot.crates.map((o, n) => {
      const [from, to] = [before.robot.crates[n], o].map((box) => [box[0] + CRATE / 2, box[1], box[2] + CRATE / 2]);
      return Math.hypot(...to.map((value, axis) => value - from[axis])) > BODY ? to : mix(from, to, share('robot'));
    });
    view.draw({
      players: [
        { ...player('runner', before.robot.at, robot.slider, share('robot')), block: crates[robot.held] },
        player('cat', before.cat, cat, share('cat')), player('mouse', before.mouse, mouse, share('mouse')),
      ],
      crates: crates.map((at, n) => ({ at, cargo: n === 0 })), whole: true, elapsed,
    });

    const [x, z] = mix([before.car.x, before.car.y], [room.car.x, room.car.y], share('car'));
    car.position.set(TRACK.x + x * TRACK.tile, 0.012, TRACK.z + z * TRACK.tile);
    const [from, to] = [before.car.heading, room.car.heading].map(([hx, hz]) => facing(hx, hz));
    car.rotation.y = turnTo(from, to, share('car'));
    for (const wheel of front) wheel.rotation.y = -0.45 * room.car.wheel;
    for (const lamp of brakes) lamp.visible = Boolean(room.braking);

    const flying = mix(before.owl, room.owl, share('owl'));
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
