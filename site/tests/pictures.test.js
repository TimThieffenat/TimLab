import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COLUMNS, filter, groups, pong, ROWS, snake, timLab } from '../src/home/scenes/pictures.js';

const model = (path) => JSON.parse(readFileSync(new URL(`../src/data/${path}`, import.meta.url))).model;

test('every picture stays on the floor from its beginning to its end', () => {
  for (const create of [timLab, () => snake(model('snake/00200.json')), groups, () => pong(model('pong/00600.json')), filter]) {
    const picture = create();
    for (let seconds = 0; seconds < picture.seconds; seconds += 1 / 30) {
      picture.step(1 / 30);
      let cubes = 0;
      picture.draw((x, y, kind, share = 1) => {
        assert.ok(Number.isInteger(x) && x >= 0 && x < COLUMNS, `${picture.name}: x ${x}`);
        assert.ok(Number.isInteger(y) && y >= 0 && y < ROWS, `${picture.name}: y ${y}`);
        assert.ok('+*#o'.includes(kind) && share > 0);
        cubes++;
      });
      assert.ok(cubes > 20);
    }
  }
});
