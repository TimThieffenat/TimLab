import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.document ??= { documentElement: null };
globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => '#888' });
globalThis.matchMedia ??= () => ({ matches: false });
const { inSlices } = await import('../src/demos/scene.js');
const { mountains } = await import('../src/demos/sky.js');

test('the mountains are the same at both ends, so that copies meet, and always the same', async () => {
  const build = async () => {
    const { geometry } = mountains({ period: 60, copies: 2, near: 42, far: 60, height: 12, seed: 2 });
    await inSlices([]); // it takes shape in small steps
    return geometry;
  };
  const land = await build();
  const [places, normals, colors, cover] = ['position', 'normal', 'color', 'cover'].map((name) => land.getAttribute(name));
  const wide = 251; // points from one end to the other
  let top = 0;
  for (let n = 0; n < places.count; n++) top = Math.max(top, places.getY(n));
  assert.ok(Math.abs(top - 11.7) < 0.01, `${top} high`);
  assert.equal(places.count % wide, 0);
  for (let start = 0; start < places.count; start += wide) {
    const end = start + wide - 1;
    assert.ok(Math.abs(places.getX(end) - places.getX(start) - 60) < 1e-4);
    for (const [list, axes] of [[places, [1, 2]], [normals, [0, 1, 2]], [colors, [0, 1, 2]], [cover, [0, 1, 2]]]) {
      for (const axis of axes) assert.equal(list.getComponent(end, axis), list.getComponent(start, axis));
    }
  }
  assert.deepEqual((await build()).getAttribute('position').array, places.array);
});
