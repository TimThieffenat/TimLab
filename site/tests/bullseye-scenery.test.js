import assert from 'node:assert/strict';
import test from 'node:test';

const brush = new Proxy({}, { get: (_, name) => (name === 'canvas' ? {} : () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) })), set: () => true });
globalThis.document ??= { documentElement: null, createElement: () => ({ getContext: () => brush }) };
globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => '#888' });
globalThis.matchMedia ??= () => ({ matches: false });
const { COURSES, lay, randomCourse } = await import('../src/demos/bullseye/courses.js');
const { buildLand, holes } = await import('../src/demos/bullseye/land.js');
const { PLACES } = await import('../src/demos/bullseye/scenery.js');

const courses = { ...Object.fromEntries(Object.entries(COURSES).map(([name, course]) => [name, lay(course)])), random: randomCourse(5) };
const away = (box, x, z) => Math.hypot(Math.max(box[0] - x, 0, x - box[3]), Math.max(box[2] - z, 0, z - box[5]));

for (const [name, { land: look }] of Object.entries(PLACES)) {
  if (!look) continue;
  for (const course of [courses[name], courses.random]) {
    test(`the land of ${name} stays out of the way, on ${course === courses.random ? 'a random course' : 'its own'}`, () => {
      const { group } = buildLand(course, look, 3);
      const places = group.children[0].geometry.getAttribute('position');
      for (let n = 0; n < places.count; n++) {
        const [x, y, z] = [places.getX(n), places.getY(n), places.getZ(n)];
        for (const box of course.floors) if (away(box, x, z) < 0.6) assert.ok(y < box[4] - 0.3, `the ground is ${y.toFixed(2)} high under a floor at ${box[4]}`);
      }
      // Trees, stones and bushes: the middle of each one is away from the floors.
      group.children.filter((mesh) => mesh.isInstancedMesh).forEach(({ instanceMatrix: { array }, count }) => {
        for (let n = 0; n < count; n++) for (const box of course.floors) assert.ok(away(box, array[16 * n + 12], array[16 * n + 14]) > 0.4);
      });
    });
  }
}

test('there is a hole wherever the course has a gap, and nowhere else', () => {
  const gaps = COURSES.rooftops.pieces.filter(({ gap }) => gap).length;
  assert.equal(holes(courses.rooftops).length, gaps);
  assert.equal(holes(courses.canyon).length, 0);
});

test('the nearest trees are drawn first, each with its own place and color', () => {
  const { group } = buildLand(courses.forest, PLACES.forest.land, 3);
  const woods = group.children.filter((mesh) => mesh.isInstancedMesh && mesh.material.alphaToCoverage);
  assert.ok(woods.length > 1);
  for (const { instanceMatrix, instanceColor, count, onBeforeRender } of woods) {
    const all = () => Array.from({ length: count }, (_, n) => [...instanceMatrix.array.slice(16 * n, 16 * n + 16), ...instanceColor.array.slice(3 * n, 3 * n + 3)].join());
    const before = all();
    onBeforeRender(null, null, { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 2, -20, 1] } });
    const far = Array.from({ length: count }, (_, n) => Math.hypot(instanceMatrix.array[16 * n + 12] - 5, instanceMatrix.array[16 * n + 14] + 20));
    for (let n = 1; n < count; n++) assert.ok(far[n] >= far[n - 1] - 1e-3);
    assert.deepEqual(all().sort(), before.sort());
  }
});
