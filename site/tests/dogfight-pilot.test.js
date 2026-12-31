// Flying Dogfight by hand: the plane goes where the visitor points, the camera follows, the instruments tell the truth.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';

globalThis.matchMedia ??= () => ({ matches: false });
const { createCamera } = await import('../src/demos/dogfight/camera.js');
const { headingOf, steer, wayOf } = await import('../src/demos/dogfight/controls.js');
const { assign, nameOf, restore, usual } = await import('../src/demos/dogfight/bindings.js');
const { edge, low, onRadar } = await import('../src/demos/dogfight/hud.js');
const { CRUISE, Dogfight, fly, FX, FZ, startOf, UY, VX, VY, VZ, X, Y, Z, load } = await import('../src/demos/dogfight/game.js');

const start = () => startOf(1)[0]; // level, toward -z
const off = (p, way) => Math.acos(Math.min(1, way.reduce((sum, value, n) => sum + value * p[FX + n], 0)));

test('the plane turns to any direction shown, stays there, and levels its wings', () => {
  for (const [yaw, pitch] of [[0, 0], [0.1, 0], [-0.6, 0.1], [1.5, 0], [-1.5, -0.3], [3.1, 0], [Math.PI, 0.2], [0, 0.6], [0.3, -0.5]]) {
    const p = start();
    const way = wayOf({ yaw, pitch });
    let [arrived, worst] = [Infinity, 0];
    for (let n = 0; n < 1200; n++) {
      fly(p, [...steer(p, way), 1, -1]);
      if (off(p, way) < 0.03) arrived = Math.min(arrived, n * 0.025);
      if (n > 900) worst = Math.max(worst, off(p, way));
      assert.ok(p.every(Number.isFinite));
    }
    if (process.env.SHOW) console.log(yaw, pitch, 'arrived', arrived, 'worst', worst.toFixed(4), 'roof', p[UY].toFixed(3));
    assert.ok(arrived < 14, `${yaw} ${pitch}: ${arrived} s`);
    assert.ok(worst < 0.03, `${yaw} ${pitch}: ${worst} off`);
    assert.ok(p[UY] > Math.cos(pitch) - 0.02, `${yaw} ${pitch}: banked`);
  }
});

test('the camera gets level again from upside down, for whoever points or watches', () => {
  for (const look of [{ aim: [0, 0, -1], yours: true }, {}]) {
    const game = new Dogfight(3);
    const camera = new PerspectiveCamera(54, 1.6, 1, 12000);
    const chase = createCamera(camera, game.ground.bind(game));
    const [plane, rival] = game.planes;
    plane[UY] = -1;
    chase.follow(plane, rival, 16, { yours: true });
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).y < -0.9);
    plane[UY] = 1;
    for (let n = 0; n < 200; n++) chase.follow(plane, rival, 16, look);
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).y > 0.9);
  }
});

test('at the end, the camera slides to the wreck without a jump and stays above the ground', () => {
  const game = new Dogfight(3);
  const camera = new PerspectiveCamera(54, 1.6, 1, 12000);
  const chase = createCamera(camera, game.ground.bind(game));
  const [plane, rival] = game.planes;
  chase.follow(plane, rival, 16);
  [rival[X], rival[Z]] = [plane[X] + 300, plane[Z] - 300];
  rival[Y] = game.ground(rival[X], rival[Z]) + 3;
  const last = camera.position.clone();
  chase.follow(plane, rival, 16, { end: rival });
  assert.ok(camera.position.distanceTo(last) < 60);
  for (let n = 0; n < 400; n++) {
    chase.follow(plane, rival, 16, { end: rival });
    assert.ok(camera.position.y > game.ground(camera.position.x, camera.position.z) + 2.9);
  }
  const wreck = new Vector3(rival[X], rival[Y], rival[Z]);
  assert.ok(camera.position.distanceTo(wreck) < 200);
  const seen = wreck.project(camera);
  assert.ok(Math.hypot(seen.x, seen.y) < 1e-6);
});

test('a direction becomes a heading and back', () => {
  const p = start();
  const way = wayOf({ yaw: 0.7, pitch: -0.4 });
  way.forEach((value, n) => (p[FX + n] = value));
  const { yaw, pitch } = headingOf(p);
  assert.ok(Math.abs(yaw - 0.7) < 1e-9 && Math.abs(pitch + 0.4) < 1e-9);
});

test('the camera stays behind the plane, above the ground, and sees it', () => {
  const game = new Dogfight(3);
  const camera = new PerspectiveCamera(54, 1.6, 1, 12000);
  const chase = createCamera(camera, game.ground.bind(game));
  const [plane, rival] = game.planes;
  const seen = () => new Vector3(plane[X], plane[Y], plane[Z]).project(camera);
  for (let n = 0; n < 1600; n++) {
    fly(plane, [Math.sin(n / 90), Math.cos(n / 70), 0, 1, -1]); // loops and rolls
    chase.follow(plane, rival, 25, { aim: n % 400 > 300 ? wayOf({ yaw: n / 50, pitch: 0.3 }) : null, looking: n % 500 > 400 });
    assert.ok(camera.position.toArray().every(Number.isFinite) && camera.quaternion.toArray().every(Number.isFinite));
    assert.ok(camera.position.y >= game.ground(camera.position.x, camera.position.z) + 2.9);
    const { x, y } = seen();
    if (camera.position.y > game.ground(camera.position.x, camera.position.z) + 4) assert.ok(Math.abs(x) < 1 && Math.abs(y) < 1, `step ${n}: ${x} ${y}`);
  }
});

test('the radar has the nose up and east on the right when flying north', () => {
  const p = start();
  const [right, ahead] = onRadar(p, p[X] + 500, p[Z] - 1000);
  assert.ok(right > 0 && ahead > 0);
  assert.equal(p[FZ], -1);
});

test('what is out of the picture is shown on the right edge', () => {
  const [x, y] = edge([50, 0], 800, 400, 20);
  assert.deepEqual([x, y], [780, 200]);
  assert.equal(edge([0, 5], 800, 400, 20)[1], 20); // above
});

test('the warning comes before the ground', () => {
  const game = new Dogfight(1);
  const [p] = game.planes;
  assert.equal(low(game, p), false);
  [p[Y], p[VY]] = [game.ground(p[X], p[Z]) + 300, -100];
  assert.equal(low(game, p), true);
});

test('a key given twice changes places, and broken settings bring the usual keys back', () => {
  const keys = usual();
  assert.equal(assign(keys, 'up', 'KeyW'), true); // W was nose down
  assert.deepEqual([keys.up, keys.down], ['KeyW', 'KeyS']);
  for (const code of ['Escape', 'Tab', 'ControlLeft', 'F5', 'Mouse3', '', undefined]) assert.equal(assign(keys, 'up', code), false);
  assert.equal(assign(keys, 'look', 'Mouse2') && assign(keys, 'faster', 'ShiftLeft'), true);
  assert.deepEqual(restore(JSON.stringify(keys)), keys);
  for (const text of [null, 'no', '{}', JSON.stringify({ ...keys, up: 'KeyS' }), JSON.stringify({ ...keys, up: 'Escape' })]) assert.deepEqual(restore(text), usual());
  assert.deepEqual(['KeyW', 'KeyA', 'Space'].map((code) => nameOf(code, String, 'fr')), ['Z', 'Q', 'Space']);
});
