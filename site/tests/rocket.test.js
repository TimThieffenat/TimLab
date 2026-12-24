import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ANSWERS, createEar, createNetwork, KEPT, listen, PITCHES } from '../src/demos/rocket/ear.js';
import { altitude, EDGE, Rocket, SPACE, STEP_MS, TOP } from '../src/demos/rocket/game.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Someone who sees where the way is free, and needs `late` ms to say it and be heard.
function play(seed, late) {
  const game = new Rocket(dice(seed));
  game.say('go');
  let [word, wait] = [null, 0];
  while (!game.done) {
    if (word && --wait <= 0) {
      game.say(word);
      word = null;
    } else if (!word && game.x === game.lane && game.advice) [word, wait] = [game.advice, late / STEP_MS];
    game.step();
  }
  return game;
}

test('there is always a way up, even for a slow voice', () => {
  for (let seed = 1; seed <= 300; seed++) assert.ok(play(seed, 700).won, `seed ${seed}`);
});

test('a rocket that nobody steers never gets to orbit', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const game = new Rocket(dice(seed));
    game.say('go');
    while (!game.done) game.step();
    assert.ok(game.hit);
  }
});

test('it goes faster and faster, and ends more than twice as fast', () => {
  const game = play(1, 700);
  assert.ok(game.won && Math.round(game.velocity) === 28000);
  const early = Object.assign(new Rocket(dice(1)), { steps: 1000 });
  let last = early.speed;
  const first = last;
  for (early.height = 1; early.height < TOP; early.height++) {
    assert.ok(early.speed > last);
    last = early.speed;
  }
  assert.ok(last / first > 2.5);
});

test('it waits for go, and stays between the edges', () => {
  const game = new Rocket(dice(5));
  game.say('left');
  game.step();
  assert.deepEqual([game.height, game.lane], [0, 0]);
  game.say('go');
  for (let n = 0; n < 4; n++) game.say('left');
  assert.equal(game.lane, -EDGE);
});

test('the altitude climbs without a jump, up to 100 km where the air ends and 400 in orbit', () => {
  for (let height = 0; height < TOP; height += 0.5) assert.ok(altitude(height + 0.5) > altitude(height));
  assert.ok(Math.abs(altitude(SPACE) - 100) < 1e-9);
  assert.equal(altitude(TOP + 1), 400);
});

const samples = read('./rocket-samples.json');
const { model } = read('../src/data/rocket/0600000.json');
const soundOf = ({ sound }) => {
  const bytes = Buffer.from(sound, 'base64');
  return Float64Array.from({ length: bytes.length / 2 }, (_, n) => bytes.readInt16LE(2 * n) / 32768);
};
const near = (values, wanted, gap) => values.forEach((value, n) => assert.ok(Math.abs(value - wanted[n]) < gap, `${value} for ${wanted[n]}`));

test('the website hears the same as the training, moment by moment', () => {
  assert.equal(samples.length, 8);
  const network = createNetwork(model);
  for (const sample of samples) {
    const rows = listen(soundOf(sample));
    assert.equal(rows.length, sample.sums.length);
    near(rows[0], sample.first, 1e-9);
    near(rows.at(-1), sample.last, 1e-9);
    let step = { state: Array(network.size).fill(0) };
    const sums = rows.map((row) => (step = network.read(row, step.state)).state.reduce((sum, value) => sum + Math.abs(value), 0));
    near(sums, sample.sums, 1e-4);
    near(step.scores, sample.scores, 1e-4);
  }
});

// The recorded voices of the page, one moment every 30 ms.
const voices = read('../src/data/rocket-voice.json');

test('it hears go, left and right once each, and shows how its memory got there', () => {
  const heard = [];
  const ear = createEar(model, 48000);
  for (const moment of voices) {
    ear.look(moment, (word) => {
      heard.push(word);
      assert.equal(ANSWERS[ear.shares.indexOf(Math.max(...ear.shares))], word);
    });
    const { sound, state, kept, reset } = ear.steps.at(-1);
    assert.deepEqual([sound, state, kept, reset].map(({ length }) => length), [PITCHES, 64, 64, 64]);
    assert.ok(state.every((value) => Math.abs(value) <= 1) && [...kept, ...reset].every((value) => value >= 0 && value <= 1));
  }
  assert.deepEqual(heard, ['go', 'left', 'right']);
  assert.equal(ear.steps.length, Math.min(KEPT, voices.length));
});

test('the pace of the microphone changes nothing, and silence is no word', () => {
  const sounds = samples.map(soundOf);
  const wordsAt = (rate) => {
    const heard = [];
    const ear = createEar(model, rate);
    const feed = (sound) => {
      const slow = Float32Array.from({ length: Math.floor((sound.length * rate) / 16000) }, (_, n) => {
        const at = (n * 16000) / rate;
        const k = Math.floor(at);
        return sound[k] + ((sound[k + 1] ?? 0) - sound[k]) * (at - k);
      });
      for (let n = 0; n < slow.length; n += 128) ear.feed(slow.subarray(n, n + 128), (word) => heard.push(word));
    };
    feed(new Float64Array(32000));
    assert.deepEqual(heard, []);
    sounds.forEach(feed);
    return heard;
  };
  const words = wordsAt(16000);
  assert.ok(words.length > 2);
  for (const rate of [44100, 48000]) assert.deepEqual(wordsAt(rate), words, `${rate} per second`);
});
