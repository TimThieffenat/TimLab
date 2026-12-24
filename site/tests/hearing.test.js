import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PITCHES, pitches } from '../src/demos/rocket/ear.js';
import { evidence, pushes, ROWS, sides, voiceOf, written } from '../src/demos/rocket/evidence.js';

// A small memory with weights drawn at random, that runs like the one of NeuroTrain.
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const linear = (from, to, bias) => ({ weight: Array.from({ length: from }, () => Array.from({ length: to }, random)), ...(bias && { bias: Array.from({ length: to }, random) }) });
const [HEARD, CELLS] = [5, 6];
const gru = { type: 'GRU', input_size: HEARD, hidden_size: CELLS };
for (const name of ['update', 'reset', 'new']) Object.assign(gru, { [`${name}_input`]: linear(HEARD, CELLS, true), [`${name}_memory`]: linear(CELLS, CELLS) });
const model = { layers: [gru, linear(CELLS, 4, true)] };

const through = ({ weight, bias }, values) => weight[0].map((_, to) => values.reduce((sum, value, from) => sum + value * weight[from][to], bias?.[to] ?? 0));
const both = (name, sound, memory) => through(gru[`${name}_input`], sound).map((value, n) => value + through(gru[`${name}_memory`], memory)[n]);
const gate = (value) => 1 / (1 + Math.exp(-value));
const scoresOf = ({ state }) => through(model.layers[1], state);
function listen(sounds) {
  let state = Array(CELLS).fill(0);
  return sounds.map((sound) => {
    const kept = both('update', sound, state).map((value) => 1 - gate(value));
    const reset = both('reset', sound, state).map(gate);
    const fresh = both('new', sound, state.map((value, n) => value * reset[n])).map(Math.tanh);
    const old = state;
    state = old.map((value, n) => kept[n] * value + (1 - kept[n]) * fresh[n]);
    const powers = scoresOf({ state }).map(Math.exp);
    return { sound, old, state, kept, reset, shares: powers.map((value) => value / powers.reduce((a, b) => a + b)) };
  });
}
const sounds = Array.from({ length: 7 }, () => Array.from({ length: HEARD }, random));
const steps = listen(sounds);

test('what is kept and what is written make the memory', () => {
  steps.forEach((step) => written(step).forEach((value, cell) => {
    assert.ok(Math.abs(value + step.kept[cell] * step.old[cell] - step.state[cell]) < 1e-12);
  }));
});

test('the pushes of the cells add up to the scores, less what all answers share', () => {
  const scores = scoresOf(steps.at(-1)).map((score, n) => score - model.layers[1].bias[n]);
  const mean = scores.reduce((a, b) => a + b) / 4;
  pushes(model, steps.at(-1)).forEach((row, n) => assert.ok(Math.abs(row.reduce((a, b) => a + b) - (scores[n] - mean)) < 1e-9));
});

test('every cell is in the group of the answer it pushes toward most', () => {
  const groups = sides(model);
  assert.deepEqual(groups.flat().sort(), [...Array(CELLS).keys()]);
  groups.forEach((group, answer) => group.forEach((cell) => assert.equal(Math.max(...model.layers[1].weight[cell]), model.layers[1].weight[cell][answer])));
});

test('the evidence is the real slope of the answer, back to the first sound', () => {
  const { shares } = steps.at(-1);
  const [answer, rival] = [...shares.keys()].sort((a, b) => shares[b] - shares[a]);
  const lead = (heard) => {
    const scores = scoresOf(listen(heard).at(-1));
    return scores[answer] - scores[rival];
  };
  const slopes = sounds.map((sound, at) => sound.map((value, pitch) => {
    const moved = (by) => sounds.map((row, n) => row.map((old, k) => (n === at && k === pitch ? old + by : old)));
    return value > 0 ? Math.max(0, (value * (lead(moved(1e-5)) - lead(moved(-1e-5)))) / 2e-5) : 0;
  }));
  const top = Math.max(...slopes.flat());
  evidence(model, steps, answer).forEach((row, at) => row.forEach((value, pitch) => assert.ok(Math.abs(value - slopes[at][pitch] / top) < 1e-6)));
});

test('after an order, the evidence stops where the memory started again', () => {
  const again = [...listen(sounds), ...steps];
  assert.deepEqual(evidence(model, again, 0).slice(-steps.length), evidence(model, steps, 0));
  assert.ok(evidence(model, again, 0).slice(0, steps.length).flat().every((value) => value === 0));
});

test('every pitch has a name', () => {
  assert.equal(ROWS.flat().length, PITCHES);
  assert.equal(pitches.length, PITCHES);
  assert.ok(ROWS.every((rows) => rows.length));
  assert.equal(voiceOf(0), 0);
});
