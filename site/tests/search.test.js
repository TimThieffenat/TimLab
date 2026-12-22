import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distance, Search } from '../src/home/scenes/search.js';

test('three distances are enough to find the hidden beacon', () => {
  for (let run = 0; run < 500; run++) {
    const search = new Search();
    let seconds = 0;
    while (search.state !== 'found') {
      search.step(1 / 30);
      seconds += 1 / 30;
      assert.ok(seconds < 30, `still searching after ${search.measures.length} measures`);
    }
    assert.equal(search.measures.length, 3);
    assert.ok(distance(search.position, search.hidden) < 1e-6);
  }
});
