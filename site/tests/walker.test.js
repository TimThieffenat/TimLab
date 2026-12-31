import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { predict } from '../src/demos/neurotrain.js';
import { Walker } from '../src/demos/walker/game.js';
import { CHOICES, MODES, RACES, labels, resultOf } from '../src/demos/walker/labels.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const folder = '../src/data/timelines/walker/';

test('the rules match the Python version exactly', () => {
  for (const { walker, draws, actions, seen, distance, fallen } of read('./walker-games.json')) {
    const game = new Walker(walker, () => draws.shift());
    const observed = actions.map((action) => {
      game.step(action);
      return game.observe();
    });
    assert.deepEqual([...observed.filter((_, i) => i % 10 === 0), observed.at(-1)], seen);
    assert.deepEqual([game.distance, game.fallen], [distance, fallen]);
  }
});

for (const mode of Object.keys(MODES)) {
  const race = RACES[mode];
  test(`every shape has its networks for ${MODES[mode]}, and they go as far as announced`, () => {
    const [bodies, legs, counts] = CHOICES.map(({ options }) => Object.keys(options));
    const names = bodies
      .flatMap((body) => legs.flatMap((leg) => counts.map((count) => `${body}-${leg}-${count}`)))
      .filter((name) => !name.endsWith('8') || name.startsWith('worm')); // only the worm has room for 8 legs
    const found = readdirSync(new URL(folder, import.meta.url)).filter((file) => file.endsWith('.json'));
    assert.deepEqual(found.sort(), names.map((name) => `${name}.json`).sort());
    const stages = read(`${folder}${names[0]}.json`).map(({ generations }) => generations);
    let [walked, announced] = [0, 0];
    for (const name of names) {
      const timeline = read(`${folder}${name}.json`);
      assert.deepEqual(timeline.map(({ generations }) => generations), stages);
      const [body, legs, count] = name.split('-');
      const { inputs, outputs } = labels(Number(count));
      const { model } = timeline.at(-1);
      const { distance } = resultOf(timeline.at(-1), mode);
      assert.equal(model.layers[0].in_features, inputs.length);
      assert.equal(model.layers.at(-2).out_features, outputs.length);
      const game = new Walker({ body, legs, count: Number(count), race });
      while (!game.done && game.steps < 180 * 30) game.step(predict(model, game.observe()));
      walked += race ? Math.min(race, game.distance) : game.distance;
      announced += distance;
    }
    // One random start per shape, compared with averages over 20.
    assert.ok(Math.abs(walked / announced - 1) < 0.15, `${walked.toFixed(0)} m walked, ${announced.toFixed(0)} m announced`);
  });
}
