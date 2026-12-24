import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createReader } from '../src/demos/digits/cnn.js';
import { ANSWERS, createEar, LENGTH, listen, SIDE } from '../src/demos/rocket/ear.js';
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

const samples = existsSync(new URL('./rocket-samples.json', import.meta.url)) ? read('./rocket-samples.json') : [];
const { model } = samples.length ? read('../src/data/rocket/0600000.json') : {};
const soundOf = ({ sound }) => {
  const bytes = Buffer.from(sound, 'base64');
  return Float64Array.from({ length: bytes.length / 2 }, (_, n) => bytes.readInt16LE(2 * n) / 32768);
};

test('the website hears the same as the training, layer by layer', () => {
  assert.equal(samples.length, 8);
  const reader = createReader(model);
  for (const sample of samples) {
    const sound = soundOf(sample);
    assert.equal(sound.length, LENGTH);
    const picture = listen(sound);
    [0, SIDE - 1, SIDE * (SIDE - 1), SIDE ** 2 - 1].forEach((n, k) => assert.ok(Math.abs(picture[n] - sample.corners[k]) < 1e-9));
    const layers = reader(picture);
    layers.forEach((values, n) => assert.ok(Math.abs(values.reduce((a, b) => a + b, 0) - sample.sums[n]) < 1e-4, `layer ${n}`));
    layers.at(-1).forEach((score, n) => assert.ok(Math.abs(score - sample.scores[n]) < 1e-6));
  }
});

test('it hears each word once, whatever the pace of the microphone, and nothing in silence', () => {
  for (const rate of [16000, 44100, 48000]) {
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
    const quiet = () => feed(new Float64Array(16000));
    quiet();
    assert.deepEqual(heard, []);
    const words = samples.filter(({ answer, scores }) => answer < 3 && scores.indexOf(Math.max(...scores)) === answer);
    for (const sample of words) {
      feed(soundOf(sample));
      quiet();
    }
    assert.deepEqual(heard, words.map(({ answer }) => ANSWERS[answer]), `${rate} per second`);
  }
});
